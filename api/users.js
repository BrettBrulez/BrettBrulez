const express = require("express");
const bcrypt = require("bcryptjs");
const pool = require("./db");
const { requireAuth, allowRoles } = require("./auth");

const router = express.Router();

// Alle gebruikersroutes vereisen een ingelogde gebruiker.
router.use(requireAuth);

// Wachtwoordhashes worden nooit teruggestuurd naar de frontend.
const selectUsers = `
  SELECT u.id, u.company_id, c.name AS company_name,
         u.first_name, u.last_name, u.email, u.phone,
         u.role, u.is_active
  FROM users AS u
  LEFT JOIN companies AS c ON c.id = u.company_id
`;

function fail(status, message) {
  const error = new Error(message);
  error.status = status;
  throw error;
}

// De API bepaalt welke gegevens een gebruiker mag zien.
// Dit mag niet uitsluitend met verborgen knoppen in Angular geregeld worden.
function visibility(user) {
  switch (user.role) {
    case "superadmin":
      return { sql: "1 = 1", params: [] };

    case "noc_admin":
      return {
        sql: "u.role IN ('client', 'badgeowner')",
        params: [],
      };

    case "security":
      return {
        sql: "u.role = 'badgeowner'",
        params: [],
      };

    case "client":
      return {
        sql: "u.role = 'badgeowner' AND u.company_id = ?",
        params: [user.company_id],
      };

    case "badgeowner":
      return {
        sql: "u.id = ?",
        params: [user.id],
      };

    default:
      fail(403, "Deze rol heeft geen toegang");
  }
}

function readId(value) {
  const id = Number(value);

  if (!Number.isSafeInteger(id) || id < 1) {
    fail(400, "Ongeldig gebruikers-ID");
  }

  return id;
}

async function findVisibleUser(actor, id) {
  const scope = visibility(actor);

  const [rows] = await pool.execute(
    `${selectUsers} WHERE (${scope.sql}) AND u.id = ?`,
    [...scope.params, id]
  );

  if (!rows[0]) {
    fail(404, "Gebruiker niet gevonden");
  }

  return rows[0];
}

// We aanvaarden alleen velden die bij de gekozen actie horen.
function validateKeys(body, allowed) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    fail(400, "Geef een JSON-object mee");
  }

  if (Object.keys(body).some((key) => !allowed.includes(key))) {
    fail(400, "De aanvraag bevat niet-toegestane velden");
  }
}

// Bij aanmaken zijn de basisvelden verplicht.
// Bij PATCH controleren we alleen meegestuurde velden.
async function profileValues(body, partial = false) {
  const values = {};

  for (const field of ["first_name", "last_name"]) {
    if (!partial || Object.hasOwn(body, field)) {
      if (
        typeof body[field] !== "string" ||
        !body[field].trim() ||
        body[field].trim().length > 100
      ) {
        fail(400, `${field} moet 1 tot 100 tekens bevatten`);
      }

      values[field] = body[field].trim();
    }
  }

  if (!partial || Object.hasOwn(body, "email")) {
    if (
      typeof body.email !== "string" ||
      body.email.trim().length > 190 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email.trim())
    ) {
      fail(400, "Geef een geldig e-mailadres op");
    }

    values.email = body.email.trim().toLowerCase();
  }

  if (Object.hasOwn(body, "phone")) {
    if (
      body.phone !== null &&
      (typeof body.phone !== "string" || body.phone.length > 30)
    ) {
      fail(400, "Telefoonnummer mag maximaal 30 tekens bevatten");
    }

    values.phone =
      body.phone === null ? null : body.phone.trim() || null;
  }

  if (!partial || Object.hasOwn(body, "password")) {
    if (
      typeof body.password !== "string" ||
      body.password.length < 8 ||
      Buffer.byteLength(body.password, "utf8") > 72
    ) {
      fail(400, "Wachtwoord: minimaal 8 tekens en maximaal 72 bytes");
    }

    values.password_hash = await bcrypt.hash(body.password, 12);
  }

  return values;
}

// Bekijk de gebruikers die bij je rol en bedrijf passen.
router.get("/", async (req, res) => {
  const scope = visibility(req.user);

  const [users] = await pool.execute(
    `${selectUsers} WHERE ${scope.sql} ORDER BY u.id`,
    scope.params
  );

  res.status(200).json(users);
});

// Dezelfde afscherming geldt bij het rechtstreeks opvragen van een ID.
router.get("/:id", async (req, res) => {
  const user = await findVisibleUser(req.user, readId(req.params.id));
  res.status(200).json(user);
});

// Superadmin wordt automatisch toegelaten door allowRoles.
router.post(
  "/",
  allowRoles("noc_admin", "client"),
  async (req, res) => {
    const body = req.body;

    validateKeys(body, [
      "first_name",
      "last_name",
      "email",
      "phone",
      "password",
      "role",
      "company_id",
    ]);

    const roles = [
      "superadmin",
      "noc_admin",
      "security",
      "client",
      "badgeowner",
    ];

    if (!roles.includes(body.role)) {
      fail(400, "Ongeldige rol");
    }

    if (
      req.user.role === "noc_admin" &&
      !["client", "badgeowner"].includes(body.role)
    ) {
      fail(403, "NOC mag alleen clients en badgeowners aanmaken");
    }

    let companyId = body.company_id ?? null;

    if (req.user.role === "client") {
      if (body.role !== "badgeowner") {
        fail(403, "Een client mag alleen badgeowners aanmaken");
      }

      if (
        Object.hasOwn(body, "company_id") &&
        companyId !== req.user.company_id
      ) {
        fail(
          403,
          "Je mag alleen voor je eigen bedrijf gebruikers aanmaken"
        );
      }

      // Gebruik het bedrijf uit het ingelogde account.
      companyId = req.user.company_id;
    }

    if (["client", "badgeowner"].includes(body.role)) {
      if (!Number.isSafeInteger(companyId) || companyId < 1) {
        fail(400, "Deze gebruiker moet bij een geldig bedrijf horen");
      }
    } else if (companyId !== null) {
      fail(400, "Interne rollen krijgen geen company_id");
    }

    const values = await profileValues(body);

    const [result] = await pool.execute(
      `INSERT INTO users
        (company_id, first_name, last_name, email,
         phone, password_hash, role)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        companyId,
        values.first_name,
        values.last_name,
        values.email,
        values.phone ?? null,
        values.password_hash,
        body.role,
      ]
    );

    const user = await findVisibleUser(req.user, result.insertId);

    res.location(`/api/users/${user.id}`).status(201).json(user);
  }
);

router.patch(
  "/:id",
  allowRoles("noc_admin", "badgeowner"),
  async (req, res) => {
    const id = readId(req.params.id);

    await findVisibleUser(req.user, id);

    const body = req.body;

    // Rol en bedrijf zijn geen bewerkbare profielvelden.
    validateKeys(body, [
      "first_name",
      "last_name",
      "email",
      "phone",
      "password",
      "is_active",
    ]);

    if (Object.hasOwn(body, "is_active")) {
      if (req.user.role === "badgeowner") {
        fail(403, "Je mag je accountstatus niet zelf wijzigen");
      }

      if (typeof body.is_active !== "boolean") {
        fail(400, "is_active moet true of false zijn");
      }

      if (id === req.user.id && !body.is_active) {
        fail(400, "Je kunt je eigen account niet deactiveren");
      }
    }

    const values = await profileValues(body, true);

    if (Object.hasOwn(body, "is_active")) {
      values.is_active = body.is_active;
    }

    const fields = Object.keys(values);

    if (!fields.length) {
      fail(400, "Geef minstens één wijziging mee");
    }

    // Kolomnamen komen alleen uit onze gecontroleerde lijst.
    // Waarden worden afzonderlijk als SQL-parameters meegegeven.
    await pool.execute(
      `UPDATE users
       SET ${fields.map((field) => `${field} = ?`).join(", ")}
       WHERE id = ?`,
      [...Object.values(values), id]
    );

    res.status(200).json(await findVisibleUser(req.user, id));
  }
);

router.delete(
  "/:id",
  allowRoles("noc_admin"),
  async (req, res) => {
    const id = readId(req.params.id);

    await findVisibleUser(req.user, id);

    if (id === req.user.id) {
      fail(400, "Je kunt je eigen account niet verwijderen");
    }

    // De database verwijdert via de foreign keys ook de badge en zaalrechten.
    await pool.execute("DELETE FROM users WHERE id = ?", [id]);

    res.status(204).send();
  }
);

// Verwachte fouten krijgen een duidelijke statuscode.
router.use((error, req, res, next) => {
  if (error.code === "ER_DUP_ENTRY") {
    return res.status(409).json({
      message: "Dit e-mailadres bestaat al",
    });
  }

  if (error.code === "ER_NO_REFERENCED_ROW_2") {
    return res.status(400).json({
      message: "Het gekozen bedrijf bestaat niet",
    });
  }

  if (error.status) {
    return res.status(error.status).json({
      message: error.message,
    });
  }

  next(error);
});

module.exports = router;
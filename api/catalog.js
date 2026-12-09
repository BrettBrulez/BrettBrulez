const express = require("express");
const pool = require("./db");
const { requireAuth, allowRoles } = require("./auth");

const router = express.Router();
const adminOnly = allowRoles("superadmin");

// NOC mag deze gegevens raadplegen. Alleen superadmin beheert ze.
router.use(requireAuth);
router.use(allowRoles("noc_admin"));

function fail(status, message) {
  const error = new Error(message);
  error.status = status;
  throw error;
}

function readId(value) {
  const number = Number(value);

  if (
    !/^\d+$/.test(String(value)) ||
    !Number.isSafeInteger(number) ||
    number < 1
  ) {
    fail(400, "Ongeldig ID.");
  }

  return number;
}

function checkBody(body, allowed) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    fail(400, "Stuur een JSON-object.");
  }

  if (Object.keys(body).some((key) => !allowed.includes(key))) {
    fail(400, "De body bevat een onbekend veld.");
  }
}

async function companyRooms(db, companyId) {
  const [rows] = await db.execute(
    `SELECT r.id, r.name, r.datacenter_id,
            d.name AS datacenter_name
     FROM company_rooms cr
     JOIN rooms r ON r.id = cr.room_id
     JOIN datacenters d ON d.id = r.datacenter_id
     WHERE cr.company_id = ?
     ORDER BY d.name, r.name`,
    [companyId]
  );

  return rows;
}

// Bekijk de zalen die aan een bedrijf toegewezen zijn.
router.get("/companies/:id/rooms", async (req, res) => {
  const id = readId(req.params.id);

  const [companies] = await pool.execute(
    "SELECT id FROM companies WHERE id = ?",
    [id]
  );

  if (!companies.length) {
    fail(404, "Bedrijf niet gevonden.");
  }

  res.json(await companyRooms(pool, id));
});

// Vervang de lijst bedrijfszalen.
// Behouden zalen behouden hun bestaande badge-rechten.
router.put("/companies/:id/rooms", adminOnly, async (req, res) => {
  const id = readId(req.params.id);

  checkBody(req.body, ["room_ids"]);

  if (
    !Array.isArray(req.body.room_ids) ||
    req.body.room_ids.length > 200
  ) {
    fail(
      400,
      "room_ids moet een lijst van maximaal 200 zaal-ID's zijn."
    );
  }

  const wanted = [
    ...new Set(req.body.room_ids.map(readId))
  ].sort((a, b) => a - b);

  const connection = await pool.getConnection();
  let result;

  try {
    await connection.beginTransaction();

    const [companies] = await connection.execute(
      "SELECT id FROM companies WHERE id = ? FOR UPDATE",
      [id]
    );

    if (!companies.length) {
      fail(404, "Bedrijf niet gevonden.");
    }

    // Controleer of alle opgegeven zalen bestaan.
    if (wanted.length) {
      const placeholders = wanted.map(() => "?").join(",");

      const [rooms] = await connection.execute(
        `SELECT id FROM rooms
         WHERE id IN (${placeholders}) FOR UPDATE`,
        wanted
      );

      if (rooms.length !== wanted.length) {
        fail(400, "Een opgegeven zaal bestaat niet.");
      }
    }

    const [current] = await connection.execute(
      `SELECT room_id FROM company_rooms
       WHERE company_id = ? FOR UPDATE`,
      [id]
    );

    const existing = current.map((room) => Number(room.room_id));

    // Verwijder uitsluitend zalen die niet meer toegewezen zijn.
    // De database verwijdert daarbij de bijbehorende badge-rechten.
    for (
      const roomId of existing.filter(
        (roomId) => !wanted.includes(roomId)
      )
    ) {
      await connection.execute(
        `DELETE FROM company_rooms
         WHERE company_id = ? AND room_id = ?`,
        [id, roomId]
      );
    }

    // Nieuwe bedrijfszalen geven niet automatisch toegang aan badges.
    for (
      const roomId of wanted.filter(
        (roomId) => !existing.includes(roomId)
      )
    ) {
      await connection.execute(
        `INSERT INTO company_rooms (company_id, room_id)
         VALUES (?, ?)`,
        [id, roomId]
      );
    }

    result = await companyRooms(connection, id);

    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }

  res.json(result);
});

// Alleen vaste, toegestane tabel- en kolomnamen komen in de SQL.
const resources = [
  {
    table: "companies",
    fields: { name: 150 },
    idColumn: "id",
    select: "SELECT id, name FROM companies",
    order: "name"
  },
  {
    table: "datacenters",
    fields: { name: 150, address: 255 },
    idColumn: "id",
    select: "SELECT id, name, address FROM datacenters",
    order: "name"
  },
  {
    table: "rooms",
    fields: { name: 100, datacenter_id: "id" },
    idColumn: "r.id",
    select: `SELECT r.id, r.name, r.datacenter_id,
                    d.name AS datacenter_name
             FROM rooms r
             JOIN datacenters d ON d.id = r.datacenter_id`,
    order: "d.name, r.name"
  }
];

function valuesFor(body, resource, partial = false) {
  checkBody(body, Object.keys(resource.fields));

  const values = {};

  for (const [field, rule] of Object.entries(resource.fields)) {
    if (partial && !Object.hasOwn(body, field)) {
      continue;
    }

    if (rule === "id") {
      values[field] = readId(body[field]);
    } else {
      if (
        typeof body[field] !== "string" ||
        !body[field].trim() ||
        body[field].trim().length > rule
      ) {
        fail(400, `${field} moet 1 tot ${rule} tekens bevatten.`);
      }

      values[field] = body[field].trim();
    }
  }

  if (!Object.keys(values).length) {
    fail(400, "Geef minstens één veld op.");
  }

  return values;
}

async function findResource(resource, id) {
  const [rows] = await pool.execute(
    `${resource.select} WHERE ${resource.idColumn} = ?`,
    [id]
  );

  if (!rows.length) {
    fail(404, "Niet gevonden.");
  }

  return rows[0];
}

// Dezelfde CRUD-regels voor bedrijven, datacenters en zalen.
for (const resource of resources) {
  const path = `/${resource.table}`;

  router.get(path, async (req, res) => {
    const [rows] = await pool.execute(
      `${resource.select} ORDER BY ${resource.order}`
    );

    res.json(rows);
  });

  router.get(`${path}/:id`, async (req, res) => {
    res.json(
      await findResource(resource, readId(req.params.id))
    );
  });

  router.post(path, adminOnly, async (req, res) => {
    const values = valuesFor(req.body, resource);
    const columns = Object.keys(values);

    const [result] = await pool.execute(
      `INSERT INTO ${resource.table} (${columns.join(",")})
       VALUES (${columns.map(() => "?").join(",")})`,
      Object.values(values)
    );

    res
      .location(`/api/${resource.table}/${result.insertId}`)
      .status(201)
      .json(await findResource(resource, result.insertId));
  });

  router.patch(`${path}/:id`, adminOnly, async (req, res) => {
    const id = readId(req.params.id);
    const values = valuesFor(req.body, resource, true);

    await findResource(resource, id);

    const assignments = Object.keys(values)
      .map((field) => `${field} = ?`)
      .join(",");

    await pool.execute(
      `UPDATE ${resource.table}
       SET ${assignments}
       WHERE id = ?`,
      [...Object.values(values), id]
    );

    res.json(await findResource(resource, id));
  });

  router.delete(`${path}/:id`, adminOnly, async (req, res) => {
    const [result] = await pool.execute(
      `DELETE FROM ${resource.table} WHERE id = ?`,
      [readId(req.params.id)]
    );

    if (!result.affectedRows) {
      fail(404, "Niet gevonden.");
    }

    res.status(204).send();
  });
}

router.use((error, req, res, next) => {
  if (error.status) {
    return res.status(error.status).json({
      message: error.message
    });
  }

  if (error.code === "ER_DUP_ENTRY") {
    return res.status(409).json({
      message: "Deze combinatie bestaat al."
    });
  }

  if (error.code === "ER_NO_REFERENCED_ROW_2") {
    return res.status(400).json({
      message: "De gekoppelde gegevens bestaan niet."
    });
  }

  if (error.code === "ER_ROW_IS_REFERENCED_2") {
    return res.status(409).json({
      message: "Dit item is nog in gebruik en kan niet verwijderd worden."
    });
  }

  next(error);
});

module.exports = router;
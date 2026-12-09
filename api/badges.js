const express = require("express");
const { randomUUID } = require("crypto");
const pool = require("./db");
const { requireAuth, allowRoles } = require("./auth");

const router = express.Router();
router.use(requireAuth);

// Scanner en beheerschermen gebruiken dezelfde statusregels.
const badgeStatusSql = `CASE
  WHEN u.role <> 'badgeowner' THEN 'invalid_owner'
  WHEN u.is_active = 0 THEN 'inactive_user'
  WHEN b.is_active = 0 THEN 'inactive_badge'
  WHEN b.valid_from > NOW() THEN 'not_yet_valid'
  WHEN b.valid_until IS NOT NULL AND b.valid_until <= NOW() THEN 'expired'
  ELSE 'valid'
END`;

// Datums blijven in de lokale MySQL-tijd.
const selectBadges = `
  SELECT b.id, b.user_id, b.company_id, b.code, b.badge_type,
    DATE_FORMAT(b.valid_from, '%Y-%m-%d %H:%i:%s') AS valid_from,
    DATE_FORMAT(b.valid_until, '%Y-%m-%d %H:%i:%s') AS valid_until,
    b.is_active,
    CONCAT(u.first_name, ' ', u.last_name) AS owner_name,
    c.name AS company_name,
    ${badgeStatusSql} AS status
  FROM badges b
  JOIN users u ON u.id = b.user_id
  JOIN companies c ON c.id = b.company_id
`;

function fail(status, message) {
  const error = new Error(message);
  error.status = status;
  throw error;
}

function readId(value) {
  if (!["string", "number"].includes(typeof value)) {
    fail(400, "Ongeldig ID");
  }

  const id = Number(value);

  if (!Number.isSafeInteger(id) || id < 1) {
    fail(400, "Ongeldig ID");
  }

  return id;
}

function validateKeys(body, allowed) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    fail(400, "Geef een JSON-object mee");
  }

  if (Object.keys(body).some((key) => !allowed.includes(key))) {
    fail(400, "De aanvraag bevat niet-toegestane velden");
  }
}

// Clients zien alleen hun bedrijf; badgeowners alleen hun eigen badge.
function scope(user) {
  if (["superadmin", "noc_admin", "security"].includes(user.role)) {
    return { sql: "1 = 1", params: [] };
  }

  if (user.role === "client") {
    return {
      sql: "b.company_id = ?",
      params: [user.company_id],
    };
  }

  if (user.role === "badgeowner") {
    return {
      sql: "b.user_id = ?",
      params: [user.id],
    };
  }

  fail(403, "Geen toegang");
}

async function addRooms(badges, db = pool) {
  if (!badges.length) return [];

  const marks = badges.map(() => "?").join(", ");

  const [rooms] = await db.execute(
    `SELECT br.badge_id, r.id, r.name, r.datacenter_id,
       d.name AS datacenter_name
     FROM badge_rooms br
     JOIN rooms r ON r.id = br.room_id
     JOIN datacenters d ON d.id = r.datacenter_id
     WHERE br.badge_id IN (${marks})
     ORDER BY r.id`,
    badges.map((badge) => badge.id)
  );

  return badges.map((badge) => ({
    ...badge,
    rooms: rooms
      .filter((room) => room.badge_id === badge.id)
      .map(({ badge_id, ...room }) => room),
  }));
}

async function findBadge(actor, id, db = pool, lock = false) {
  const access = scope(actor);

  const [rows] = await db.execute(
    `${selectBadges}
     WHERE (${access.sql}) AND b.id = ?
     LIMIT 1
     ${lock ? "FOR UPDATE" : ""}`,
    [...access.params, id]
  );

  if (!rows[0]) {
    fail(404, "Badge niet gevonden");
  }

  return (await addRooms(rows, db))[0];
}

// Badge en zaalrechten worden samen opgeslagen.
// Bij een fout draaien we de wijzigingen terug.
async function transaction(action) {
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();
    const result = await action(connection);
    await connection.commit();
    return result;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

// Aanvaard ook de notatie van een HTML datetime-local-veld.
function readDate(value) {
  const match =
    typeof value === "string" &&
    value.match(
      /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/
    );

  if (!match) {
    fail(400, "Gebruik voor datums YYYY-MM-DD HH:mm:ss");
  }

  const [year, month, day, hour, minute, second] = [
    ...match.slice(1, 6),
    match[6] || "00",
  ].map(Number);

  const date = new Date(
    Date.UTC(year, month - 1, day, hour, minute, second)
  );

  if (
    year < 1000 ||
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day ||
    date.getUTCHours() !== hour ||
    date.getUTCMinutes() !== minute ||
    date.getUTCSeconds() !== second
  ) {
    fail(400, "Ongeldige datum of tijd");
  }

  return `${match[1]}-${match[2]}-${match[3]} ${match[4]}:${match[5]}:${match[6] || "00"}`;
}

async function badgeValues(body, current, db) {
  const type = Object.hasOwn(body, "badge_type")
    ? body.badge_type
    : current?.badge_type;

  if (!["permanent", "temporary"].includes(type)) {
    fail(400, "Ongeldig badgetype");
  }

  let start = current?.valid_from;

  if (Object.hasOwn(body, "valid_from")) {
    start = readDate(body.valid_from);
  } else if (!start) {
    const [rows] = await db.execute(
      "SELECT DATE_FORMAT(NOW(), '%Y-%m-%d %H:%i:%s') AS current_time_value"
    );

    start = rows[0].current_time_value;
  }

  let end = current?.valid_until ?? null;

  if (Object.hasOwn(body, "valid_until")) {
    end =
      body.valid_until === null || body.valid_until === ""
        ? null
        : readDate(body.valid_until);
  }

  if (type === "temporary" && !end) {
    fail(400, "Een tijdelijke badge vereist een einddatum");
  }

  if (end && end <= start) {
    fail(400, "De einddatum moet na de begindatum liggen");
  }

  if (
    Object.hasOwn(body, "is_active") &&
    typeof body.is_active !== "boolean"
  ) {
    fail(400, "is_active moet true of false zijn");
  }

  const roomIds = Object.hasOwn(body, "room_ids")
    ? body.room_ids
    : current?.rooms.map((room) => room.id) ?? [];

  if (
    !Array.isArray(roomIds) ||
    roomIds.length > 200 ||
    roomIds.some((id) => !Number.isSafeInteger(id) || id < 1)
  ) {
    fail(400, "room_ids moet een lijst met geldige zaal-ID's zijn");
  }

  return {
    type,
    start,
    end,
    active:
      body.is_active ?? (current ? Boolean(current.is_active) : true),
    roomIds: [...new Set(roomIds)].sort((a, b) => a - b),
  };
}

// Elk individueel zaalrecht moet binnen het bedrijf passen.
async function validateRooms(db, companyId, roomIds) {
  if (!roomIds.length) return;

  const marks = roomIds.map(() => "?").join(", ");

  const [rows] = await db.execute(
    `SELECT room_id FROM company_rooms
     WHERE company_id = ? AND room_id IN (${marks})
     ORDER BY room_id FOR UPDATE`,
    [companyId, ...roomIds]
  );

  if (rows.length !== roomIds.length) {
    fail(
      400,
      "Niet alle gekozen zalen horen bij het bedrijf van de badgeowner"
    );
  }
}

async function saveRooms(db, badgeId, companyId, roomIds) {
  await db.execute(
    "DELETE FROM badge_rooms WHERE badge_id = ?",
    [badgeId]
  );

  for (const roomId of roomIds) {
    await db.execute(
      `INSERT INTO badge_rooms (badge_id, room_id, company_id)
       VALUES (?, ?, ?)`,
      [badgeId, roomId, companyId]
    );
  }
}

// Deze route staat vóór /:id.
router.get(
  "/available-rooms",
  allowRoles("noc_admin", "client"),
  async (req, res) => {
    const companyId = readId(
      req.query.company_id ?? req.user.company_id
    );

    if (
      req.user.role === "client" &&
      companyId !== req.user.company_id
    ) {
      fail(403, "Je mag alleen zalen van je eigen bedrijf raadplegen");
    }

    const [rooms] = await pool.execute(
      `SELECT r.id, r.name, r.datacenter_id,
         d.name AS datacenter_name
       FROM company_rooms cr
       JOIN rooms r ON r.id = cr.room_id
       JOIN datacenters d ON d.id = r.datacenter_id
       WHERE cr.company_id = ?
       ORDER BY d.name, r.name`,
      [companyId]
    );

    res.json(rooms);
  }
);

router.get("/", async (req, res) => {
  const access = scope(req.user);

  const [rows] = await pool.execute(
    `${selectBadges} WHERE ${access.sql} ORDER BY b.id`,
    access.params
  );

  res.json(await addRooms(rows));
});

router.get("/:id", async (req, res) => {
  res.json(await findBadge(req.user, readId(req.params.id)));
});

router.post(
  "/",
  allowRoles("noc_admin", "client"),
  async (req, res) => {
    validateKeys(req.body, [
      "user_id",
      "code",
      "badge_type",
      "valid_from",
      "valid_until",
      "is_active",
      "room_ids",
    ]);

    const userId = readId(req.body.user_id);
    const code = req.body.code ?? randomUUID();

    if (
      typeof code !== "string" ||
      !/^[A-Za-z0-9_-]{1,100}$/.test(code)
    ) {
      fail(
        400,
        "Badgecode: maximaal 100 letters, cijfers, streepjes of underscores"
      );
    }

    const id = await transaction(async (db) => {
      const [owners] = await db.execute(
        `SELECT id, company_id, role
         FROM users WHERE id = ? FOR UPDATE`,
        [userId]
      );

      const owner = owners[0];

      if (!owner) {
        fail(404, "Badgeowner niet gevonden");
      }

      if (owner.role !== "badgeowner" || !owner.company_id) {
        fail(400, "Kies een badgeowner die bij een bedrijf hoort");
      }

      if (
        req.user.role === "client" &&
        owner.company_id !== req.user.company_id
      ) {
        fail(403, "Je mag alleen badges voor je eigen bedrijf aanmaken");
      }

      const values = await badgeValues(req.body, null, db);

      await validateRooms(db, owner.company_id, values.roomIds);

      const [result] = await db.execute(
        `INSERT INTO badges
         (user_id, company_id, code, badge_type,
          valid_from, valid_until, is_active)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          userId,
          owner.company_id,
          code,
          values.type,
          values.start,
          values.end,
          values.active,
        ]
      );

      await saveRooms(
        db,
        result.insertId,
        owner.company_id,
        values.roomIds
      );

      return result.insertId;
    });

    res
      .location(`/api/badges/${id}`)
      .status(201)
      .json(await findBadge(req.user, id));
  }
);

router.patch(
  "/:id",
  allowRoles("noc_admin"),
  async (req, res) => {
    validateKeys(req.body, [
      "badge_type",
      "valid_from",
      "valid_until",
      "is_active",
      "room_ids",
    ]);

    if (!Object.keys(req.body).length) {
      fail(400, "Geef minstens één wijziging mee");
    }

    const id = readId(req.params.id);

    await transaction(async (db) => {
      const current = await findBadge(req.user, id, db, true);
      const values = await badgeValues(req.body, current, db);

      await validateRooms(db, current.company_id, values.roomIds);

      await db.execute(
        `UPDATE badges
         SET badge_type = ?, valid_from = ?,
             valid_until = ?, is_active = ?
         WHERE id = ?`,
        [values.type, values.start, values.end, values.active, id]
      );

      if (Object.hasOwn(req.body, "room_ids")) {
        await saveRooms(
          db,
          id,
          current.company_id,
          values.roomIds
        );
      }
    });

    res.json(await findBadge(req.user, id));
  }
);

router.delete(
  "/:id",
  allowRoles("noc_admin"),
  async (req, res) => {
    const id = readId(req.params.id);

    await transaction(async (db) => {
      await findBadge(req.user, id, db, true);
      await db.execute("DELETE FROM badges WHERE id = ?", [id]);
    });

    res.status(204).send();
  }
);

router.use((error, req, res, next) => {
  if (error.code === "ER_DUP_ENTRY") {
    return res.status(409).json({
      message:
        "Deze gebruiker heeft al een badge, of de badgecode bestaat al",
    });
  }

  if (error.code === "ER_NO_REFERENCED_ROW_2") {
    return res.status(400).json({
      message: "De gebruiker of zaalrelatie is niet beschikbaar",
    });
  }

  if (error.status) {
    return res.status(error.status).json({
      message: error.message,
    });
  }

  next(error);
});

module.exports = {
  badgesRouter: router,
  badgeStatusSql,
};
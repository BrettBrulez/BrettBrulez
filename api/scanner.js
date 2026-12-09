const express = require("express");
const { timingSafeEqual } = require("crypto");
const pool = require("./db");
const { badgeStatusSql } = require("./badges");

const router = express.Router();

// Een scanner gebruikt een aparte sleutel.
// Een menselijke logincookie vervangt deze sleutel niet.
router.use((req, res, next) => {
  const expected = Buffer.from(
    process.env.SCANNER_API_KEY || ""
  );

  const received = Buffer.from(
    req.get("X-Scanner-Key") || ""
  );

  if (
    expected.length < 64 ||
    received.length !== expected.length ||
    !timingSafeEqual(received, expected)
  ) {
    return res.status(401).json({
      message: "Ongeldige scannersleutel",
    });
  }

  next();
});

router.get("/check", async (req, res) => {
  const code = req.query.code;
  const roomId = Number(req.query.room_id);

  if (
    typeof code !== "string" ||
    !code ||
    code.length > 100 ||
    !Number.isSafeInteger(roomId) ||
    roomId < 1
  ) {
    return res.status(400).json({
      message: "Geef een badgecode en geldig room_id mee",
    });
  }

  // Controleer geldigheid én individueel zaalrecht.
  // Een zaal van het bedrijf is niet automatisch toegankelijk.
  const [rows] = await pool.execute(
    `SELECT b.id, ${badgeStatusSql} AS status,
       EXISTS (
         SELECT 1
         FROM badge_rooms br
         JOIN company_rooms cr
           ON cr.company_id = br.company_id
           AND cr.room_id = br.room_id
         WHERE br.badge_id = b.id
           AND br.company_id = b.company_id
           AND br.room_id = ?
       ) AS room_access
     FROM badges b
     JOIN users u ON u.id = b.user_id
     WHERE b.code = ?
     LIMIT 1`,
    [roomId, code]
  );

  const badge = rows[0];

  if (!badge) {
    return res.status(200).json({
      allowed: false,
      reason: "unknown_badge",
      room_id: roomId,
    });
  }

  const allowed =
    badge.status === "valid" && Boolean(badge.room_access);

  const reason =
    badge.status !== "valid"
      ? badge.status
      : badge.room_access
        ? "allowed"
        : "no_room_access";

  res.status(200).json({
    allowed,
    reason,
    badge_id: badge.id,
    room_id: roomId,
  });
});

module.exports = router;
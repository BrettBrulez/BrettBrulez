const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { rateLimit } = require("express-rate-limit");
const pool = require("./db");

const router = express.Router();

// HttpOnly verhindert dat frontend-JavaScript het JWT uitleest.
// In productie gebruiken we HTTPS en dus een Secure-cookie.
const cookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax",
  path: "/",
};

// Geef uitsluitend toegestane gegevens terug aan de frontend.
// De wachtwoordhash wordt nooit meegestuurd.
function publicUser(user) {
  return {
    id: user.id,
    company_id: user.company_id,
    first_name: user.first_name,
    last_name: user.last_name,
    email: user.email,
    phone: user.phone,
    role: user.role,
  };
}

// Deze extra header beschermt samen met onze strikte CORS-instelling
// tegen wijzigende browserrequests vanaf een vreemde website.
function csrfProtection(req, res, next) {
  const changingMethods = ["POST", "PUT", "PATCH", "DELETE"];

  if (!changingMethods.includes(req.method)) {
    return next();
  }

  const allowedOrigin =
    process.env.FRONTEND_ORIGIN || "http://localhost:4200";

  const origin = req.get("Origin");

  // Insomnia stuurt normaal geen Origin-header.
  // Een browser-origin die wel aanwezig is, moet exact kloppen.
  if (origin && origin !== allowedOrigin) {
    return res.status(403).json({
      message: "Deze browser-origin is niet toegestaan",
    });
  }

  if (req.get("X-CSRF-Protection") !== "1") {
    return res.status(403).json({
      message: "De verplichte CSRF-beveiligingsheader ontbreekt",
    });
  }

  next();
}

// Controleer het JWT en haal de actuele gebruiker op.
// Zo houden we rekening met gewijzigde rollen en gedeactiveerde accounts.
async function requireAuth(req, res, next) {
  const token = req.cookies.access_token;

  if (!token) {
    return res.status(401).json({
      message: "Je moet eerst inloggen",
    });
  }

  let payload;

  try {
    payload = jwt.verify(token, process.env.JWT_SECRET, {
      algorithms: ["HS256"],
      issuer: "badgemanagement-api",
      audience: "badgemanagement-app",
    });

    if (
      typeof payload.sub !== "string" ||
      !/^[1-9]\d*$/.test(payload.sub)
    ) {
      throw new Error("Ongeldige gebruikersidentificatie");
    }
  } catch (error) {
    res.clearCookie("access_token", cookieOptions);

    return res.status(401).json({
      message: "Je login is ongeldig of verlopen",
    });
  }

  const [rows] = await pool.execute(
    "SELECT * FROM users WHERE id = ? LIMIT 1",
    [payload.sub]
  );

  const user = rows[0];

  if (!user || !user.is_active) {
    res.clearCookie("access_token", cookieOptions);

    return res.status(401).json({
      message: "Dit account is niet beschikbaar",
    });
  }

  req.user = publicUser(user);
  next();
}

// Gebruik deze controle na requireAuth.
// De superadmin krijgt volgens de examenopdracht toegang tot alles.
function allowRoles(...roles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        message: "Je moet eerst inloggen",
      });
    }

    if (
      req.user.role === "superadmin" ||
      roles.includes(req.user.role)
    ) {
      return next();
    }

    return res.status(403).json({
      message: "Je hebt geen toestemming voor deze actie",
    });
  };
}

// Beperk mislukte loginpogingen per IP-adres.
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: {
    message: "Te veel loginpogingen. Probeer over 15 minuten opnieuw.",
  },
});

router.post("/login", loginLimiter, async (req, res) => {
  const { email, password } = req.body || {};

  if (
    typeof email !== "string" ||
    typeof password !== "string" ||
    !email.trim() ||
    !password ||
    email.trim().length > 190 ||
    Buffer.byteLength(password, "utf8") > 72
  ) {
    return res.status(400).json({
      message: "Geef een geldig e-mailadres en wachtwoord op",
    });
  }

  // Parameters voorkomen dat invoer als SQL-code wordt uitgevoerd.
  const [rows] = await pool.execute(
    "SELECT * FROM users WHERE email = ? LIMIT 1",
    [email.trim().toLowerCase()]
  );

  const user = rows[0];

  if (!user || !user.is_active) {
    return res.status(401).json({
      message: "Ongeldige inloggegevens",
    });
  }

  const passwordMatches = await bcrypt.compare(
    password,
    user.password_hash
  );

  if (!passwordMatches) {
    return res.status(401).json({
      message: "Ongeldige inloggegevens",
    });
  }

  const token = jwt.sign({}, process.env.JWT_SECRET, {
    algorithm: "HS256",
    subject: String(user.id),
    issuer: "badgemanagement-api",
    audience: "badgemanagement-app",
    expiresIn: "2h",
  });

  // Bewaar het JWT in een HttpOnly-cookie, niet in localStorage.
  res.cookie("access_token", token, {
    ...cookieOptions,
    maxAge: 2 * 60 * 60 * 1000,
  });

  res.status(200).json({
    message: "Succesvol ingelogd",
    user: publicUser(user),
  });
});

router.get("/me", requireAuth, (req, res) => {
  res.status(200).json({
    user: req.user,
  });
});

router.post("/logout", (req, res) => {
  res.clearCookie("access_token", cookieOptions);
  res.status(204).send();
});

module.exports = {
  authRouter: router,
  requireAuth,
  allowRoles,
  csrfProtection,
};
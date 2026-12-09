const path = require("path");

// Laad de instellingen voordat de andere bestanden ze gebruiken.
require("dotenv").config({
  path: path.join(__dirname, ".env"),
});

const express = require("express");
const cors = require("cors");
const cookieParser = require("cookie-parser");
const pool = require("./db");

const {
  authRouter,
  requireAuth,
  allowRoles,
  csrfProtection,
} = require("./auth");

const usersRouter = require("./users");

const app = express();
const port = Number(process.env.PORT || 3000);

// Alleen onze frontend mag browserrequests met cookies uitvoeren.
app.use(
  cors({
    origin: process.env.FRONTEND_ORIGIN || "http://localhost:4200",
    credentials: true,
  })
);

app.use(cookieParser());

// Bescherm alle wijzigende routes, inclusief login en logout.
app.use(csrfProtection);

app.use(express.json({ limit: "100kb" }));

// Voorkom dat oude logininformatie uit een cache wordt getoond.
app.use((req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});

app.get("/", (req, res) => {
  res.status(200).json({
    message: "Badgemanagement API werkt",
  });
});

app.get("/api/health", async (req, res) => {
  try {
    await pool.execute("SELECT 1");

    res.status(200).json({
      status: "ok",
      database: "verbonden",
    });
  } catch (error) {
    console.error("Databasecontrole mislukt:", error.code);

    res.status(503).json({
      status: "error",
      message: "Database niet beschikbaar",
    });
  }
});

// Verbind de aparte routebestanden met hun URL.
app.use("/api/auth", authRouter);
app.use("/api/users", usersRouter);

// Superadmin en NOC mogen de volledige bedrijvenlijst raadplegen.
app.get(
  "/api/companies",
  requireAuth,
  allowRoles("superadmin", "noc_admin"),
  async (req, res) => {
    const [companies] = await pool.execute(
      "SELECT id, name FROM companies ORDER BY name"
    );

    res.status(200).json(companies);
  }
);

app.use((req, res) => {
  res.status(404).json({
    message: "Endpoint niet gevonden",
  });
});

app.use((error, req, res, next) => {
  if (error.type === "entity.parse.failed") {
    return res.status(400).json({
      message: "Ongeldige JSON in de request body",
    });
  }

  if (error.type === "entity.too.large") {
    return res.status(413).json({
      message: "De request body is te groot",
    });
  }

  console.error("Onverwachte fout:", error.message);

  res.status(500).json({
    message: "Er is een interne serverfout opgetreden",
  });
});

async function startServer() {
  if (
    !process.env.JWT_SECRET ||
    process.env.JWT_SECRET.length < 64
  ) {
    console.error(
      "JWT_SECRET ontbreekt of is te kort. Gebruik de sleutel uit Warp."
    );
    process.exit(1);
  }

  try {
    await pool.execute("SELECT 1");
    console.log("MySQL-verbinding geslaagd.");

    const server = app.listen(port, () => {
      console.log(`API gestart op http://localhost:${port}`);
    });

    server.on("error", (error) => {
      console.error("Server starten mislukt:", error.code);
      process.exit(1);
    });
  } catch (error) {
    console.error("Databaseverbinding mislukt:", error.code);
    console.error("Controleer je MySQL-verbinding en api/.env.");
    process.exit(1);
  }
}

startServer();
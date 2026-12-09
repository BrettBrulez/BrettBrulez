require("dotenv").config({
  path: require("path").join(__dirname, ".env")
});

const express = require("express");
const cors = require("cors");
const cookieParser = require("cookie-parser");

const pool = require("./db");
const { authRouter, csrfProtection } = require("./auth");
const usersRouter = require("./users");
const { badgesRouter } = require("./badges");
const scannerRouter = require("./scanner");
const catalogRouter = require("./catalog");

const app = express();
const port = Number(process.env.PORT || 3000);

app.disable("x-powered-by");

// Alleen onze Angular-frontend krijgt toegang via de browser.
app.use(
  cors({
    origin: process.env.FRONTEND_ORIGIN || "http://localhost:4200",
    credentials: true
  })
);

app.use(cookieParser());
app.use(csrfProtection);
app.use(express.json({ limit: "100kb" }));

// Persoonlijke gegevens worden niet gecachet.
app.use((req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});

app.get("/", (req, res) => {
  res.json({ message: "Badgemanagement API" });
});

app.get("/api/health", async (req, res) => {
  try {
    await pool.execute("SELECT 1");

    res.json({
      status: "ok",
      database: "verbonden"
    });
  } catch (error) {
    res.status(503).json({
      status: "error",
      database: "niet bereikbaar"
    });
  }
});

// Routes voor authenticatie en beheer.
app.use("/api/auth", authRouter);
app.use("/api/users", usersRouter);
app.use("/api/badges", badgesRouter);

// Scanners gebruiken hun eigen API-sleutel.
app.use("/api/access", scannerRouter);

// Bedrijven, datacenters, zalen en bedrijfszalen.
app.use("/api", catalogRouter);

app.use((req, res) => {
  res.status(404).json({
    message: "Endpoint niet gevonden."
  });
});

// Centrale foutafhandeling.
app.use((error, req, res, next) => {
  if (error.type === "entity.parse.failed") {
    return res.status(400).json({
      message: "Ongeldige JSON in de body."
    });
  }

  if (error.type === "entity.too.large") {
    return res.status(413).json({
      message: "De body is te groot."
    });
  }

  console.error(error);

  res.status(500).json({
    message: "Er ging iets mis op de server."
  });
});

async function start() {
  for (const name of ["JWT_SECRET", "SCANNER_API_KEY"]) {
    if (!process.env[name] || process.env[name].length < 64) {
      console.error(
        `${name} moet minstens 64 tekens bevatten in .env.`
      );

      process.exit(1);
    }
  }

  try {
    await pool.execute("SELECT 1");

    console.log("MySQL-verbinding geslaagd.");

    const server = app.listen(port, () => {
      console.log(`API gestart op http://localhost:${port}`);
    });

    server.on("error", (error) => {
      console.error("API kon niet starten:", error.code);
      process.exit(1);
    });
  } catch (error) {
    console.error(
      "MySQL-verbinding mislukt:",
      error.code || error.message
    );

    process.exit(1);
  }
}

start();
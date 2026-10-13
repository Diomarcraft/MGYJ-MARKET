// Arranque en el hosting (Railway, Render, VPS…):
//   1. Si la base de datos está VACÍA (primer despliegue), crea la
//      estructura y los catálogos desde database/esquema_actual.sql.
//   2. Aplica las migraciones pendientes (son aditivas e idempotentes).
//   3. Crea las carpetas de archivos (UPLOADS_DIR, PRIVATE_UPLOADS_DIR).
//   4. Inicia el servidor.
//
//   npm run start:prod
require("dotenv").config({ path: require("path").join(__dirname, "../.env") });
require("../src/config/dbEnv");
const fs = require("fs");
const path = require("path");
const mysql = require("mysql2/promise");

async function connectWithRetry() {
  const cfg = {
    host: process.env.DB_HOST || "localhost",
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "",
    database: process.env.DB_NAME || "mgyj_market_db",
    multipleStatements: true,
    charset: "utf8mb4",
  };
  // El MySQL del hosting puede tardar unos segundos en aceptar conexiones.
  for (let i = 1; ; i++) {
    try {
      return await mysql.createConnection(cfg);
    } catch (err) {
      if (i >= 15) throw err;
      console.log(`⏳ Esperando a MySQL (${err.code || err.message})… intento ${i}/15`);
      await new Promise((r) => setTimeout(r, 4000));
    }
  }
}

(async () => {
  const db = process.env.DB_NAME || "mgyj_market_db";
  const conn = await connectWithRetry();
  try {
    const [[{ n }]] = await conn.query(
      "SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema = ?",
      [db]
    );
    if (Number(n) === 0) {
      console.log(`🆕 La base "${db}" está vacía: creando estructura y catálogos…`);
      await conn.query(fs.readFileSync(path.join(__dirname, "../database/esquema_actual.sql"), "utf8"));
      console.log("✅ Estructura creada. Crea tu cuenta en la web con el correo de INITIAL_ADMIN_EMAIL para ser administrador.");
    }
  } finally {
    await conn.end();
  }

  await require("./migrate").run(db);

  for (const dir of [process.env.UPLOADS_DIR, process.env.PRIVATE_UPLOADS_DIR, process.env.BACKUP_DIR].filter(Boolean)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  require("../src/server");
})().catch((err) => {
  console.error("❌ No se pudo arrancar:", err.message);
  process.exit(1);
});

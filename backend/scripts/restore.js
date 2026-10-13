// Restaura una copia hecha con `npm run backup` en una base de datos.
//
//   npm run backup:restore -- <carpeta_de_la_copia> <base_destino> [--force]
//
// Por seguridad, si la base destino ya tiene tablas se detiene (usa
// --force solo si de verdad quieres reemplazarla). Las imágenes se
// restauran copiando la carpeta uploads/ de la copia a backend/uploads.
require("dotenv").config({ path: require("path").join(__dirname, "../.env") });
require("../src/config/dbEnv");
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const mysql = require("mysql2/promise");

(async () => {
  const [dir, database] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
  const force = process.argv.includes("--force");
  if (!dir || !database) {
    console.log("Uso: npm run backup:restore -- <carpeta_de_la_copia> <base_destino> [--force]");
    process.exit(1);
  }
  if (!/^[A-Za-z0-9_]+$/.test(database)) throw new Error("Nombre de base inválido.");
  const sql = zlib.gunzipSync(fs.readFileSync(path.join(path.resolve(dir), "db.sql.gz"))).toString("utf8");
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || "localhost",
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "",
    multipleStatements: true,
    charset: "utf8mb4",
  });
  try {
    await conn.query(`CREATE DATABASE IF NOT EXISTS \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    const [[{ n }]] = await conn.query("SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema = ?", [database]);
    if (n > 0 && !force) {
      console.error(`❌ La base "${database}" ya tiene ${n} tablas. Usa otra base o agrega --force para reemplazarla.`);
      process.exit(1);
    }
    await conn.query(`USE \`${database}\``);
    // mysqldump escribe DEFINER=usuario@host en vistas/procedimientos; se quita para que no falle en otro servidor.
    await conn.query(sql.replace(/DEFINER=`[^`]+`@`[^`]+`\s*/g, ""));
    const [[{ t }]] = await conn.query("SELECT COUNT(*) AS t FROM information_schema.tables WHERE table_schema = ?", [database]);
    console.log(`✅ Copia restaurada en "${database}" (${t} tablas).`);
  } finally {
    await conn.end();
  }
})().catch((err) => {
  console.error("❌ No se pudo restaurar:", err.message);
  process.exit(1);
});

// Copia de seguridad: base de datos (comprimida) + imágenes subidas.
//
//   npm run backup
//
// Cada copia queda en BACKUP_DIR (por defecto backend/backups/) en una
// carpeta con la fecha:  2026-10-08_030000/db.sql.gz  y  .../uploads/
// Se conservan las últimas BACKUP_KEEP (por defecto 14) y se borran las
// más viejas. Usa mysqldump si está instalado (MYSQLDUMP_PATH o en el
// PATH); si no, un volcado hecho en Node con el mismo resultado.
//
// IMPORTANTE: una copia en el mismo disco no te protege si el servidor
// se daña. Sube la carpeta a otro lugar (Google Drive, S3, otro equipo).
// Restaurar: npm run backup:restore -- <carpeta> <base_destino>
require("dotenv").config({ path: require("path").join(__dirname, "../.env") });
require("../src/config/dbEnv");
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const { spawn, spawnSync } = require("child_process");
const { pipeline } = require("stream/promises");
const mysql = require("mysql2/promise");

const DB = {
  host: process.env.DB_HOST || "localhost",
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "",
  database: process.env.DB_NAME || "mgyj_market",
};
const BACKUP_DIR = path.resolve(process.env.BACKUP_DIR || path.join(__dirname, "../backups"));
const KEEP = Math.max(1, Number(process.env.BACKUP_KEEP) || 14);
const UPLOADS = path.resolve(process.env.UPLOADS_DIR || path.join(__dirname, "../uploads"));

function findMysqldump() {
  const candidates = [process.env.MYSQLDUMP_PATH, "mysqldump"].filter(Boolean);
  for (const c of candidates) {
    const r = spawnSync(c, ["--version"], { stdio: "ignore" });
    if (r.status === 0) return c;
  }
  return null;
}

async function dumpWithMysqldump(bin, outFile) {
  const args = [
    `--host=${DB.host}`, `--port=${DB.port}`, `--user=${DB.user}`,
    "--single-transaction", "--routines", "--triggers", "--events",
    "--default-character-set=utf8mb4", "--set-gtid-purged=OFF", "--no-tablespaces",
    DB.database,
  ];
  // La contraseña va por variable de entorno, no en la línea de comandos.
  const child = spawn(bin, args, { env: { ...process.env, MYSQL_PWD: DB.password } });
  let stderr = "";
  child.stderr.on("data", (d) => { stderr += d; });
  const done = new Promise((resolve, reject) => {
    child.on("error", reject);
    child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(stderr.trim() || `mysqldump terminó con código ${code}`))));
  });
  await Promise.all([pipeline(child.stdout, zlib.createGzip(), fs.createWriteStream(outFile)), done]);
}

// Volcado en Node: estructura + datos (sin procedimientos ni triggers).
async function dumpWithNode(outFile) {
  const conn = await mysql.createConnection({
    ...DB, dateStrings: true, charset: "utf8mb4", supportBigNumbers: true, bigNumberStrings: true,
    // Columnas JSON como texto (si no, llegan como objeto y se escaparían mal).
    typeCast: (field, next) => (field.type === "JSON" ? field.string("utf8") : next()),
  });
  const gz = zlib.createGzip();
  const finished = pipeline(gz, fs.createWriteStream(outFile));
  const w = (s) => new Promise((r) => (gz.write(s) ? r() : gz.once("drain", r)));
  try {
    await w(`-- Copia de ${DB.database} - ${new Date().toISOString()}\nSET NAMES utf8mb4;\nSET FOREIGN_KEY_CHECKS=0;\n\n`);
    const [tables] = await conn.query(
      "SELECT table_name AS t, table_type AS k FROM information_schema.tables WHERE table_schema = ? ORDER BY table_type, table_name",
      [DB.database]
    );
    for (const { t, k } of tables) {
      if (k === "VIEW") {
        const [[v]] = await conn.query(`SHOW CREATE VIEW \`${t}\``);
        await w(`DROP VIEW IF EXISTS \`${t}\`;\n${v["Create View"]};\n\n`);
        continue;
      }
      const [[c]] = await conn.query(`SHOW CREATE TABLE \`${t}\``);
      await w(`DROP TABLE IF EXISTS \`${t}\`;\n${c["Create Table"]};\n\n`);
      const [rows] = await conn.query(`SELECT * FROM \`${t}\``);
      for (let i = 0; i < rows.length; i += 200) {
        const chunk = rows.slice(i, i + 200).map((r) => `(${Object.values(r).map((v) => conn.escape(v)).join(",")})`);
        await w(`INSERT INTO \`${t}\` VALUES\n${chunk.join(",\n")};\n`);
      }
      await w("\n");
    }
    await w("SET FOREIGN_KEY_CHECKS=1;\n");
  } finally {
    gz.end();
    await conn.end();
  }
  await finished;
}

function removeOld() {
  const dirs = fs.readdirSync(BACKUP_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory() && /^\d{4}-\d{2}-\d{2}_\d{6}$/.test(d.name))
    .map((d) => d.name)
    .sort();
  for (const old of dirs.slice(0, Math.max(0, dirs.length - KEEP))) {
    fs.rmSync(path.join(BACKUP_DIR, old), { recursive: true, force: true });
    console.log("Copia vieja borrada:", old);
  }
}

async function run() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  const target = path.join(BACKUP_DIR, stamp);
  fs.mkdirSync(target, { recursive: true });

  const dbFile = path.join(target, "db.sql.gz");
  const bin = process.env.BACKUP_USE_NODE === "true" ? null : findMysqldump();
  if (bin) await dumpWithMysqldump(bin, dbFile);
  else await dumpWithNode(dbFile);
  console.log(`✅ Base de datos ${DB.database} → ${dbFile} (${(fs.statSync(dbFile).size / 1024).toFixed(0)} KB, ${bin ? "mysqldump" : "volcado Node"})`);

  if (fs.existsSync(UPLOADS)) {
    fs.cpSync(UPLOADS, path.join(target, "uploads"), { recursive: true });
    console.log("✅ Imágenes copiadas →", path.join(target, "uploads"));
  }
  // Documentos de verificación de vendedores (ya van cifrados; sin
  // PAYOUT_ENCRYPTION_KEY no se pueden abrir: guárdala aparte).
  const PRIVATE = path.resolve(process.env.PRIVATE_UPLOADS_DIR || path.join(__dirname, "../private_uploads"));
  if (fs.existsSync(PRIVATE)) {
    fs.cpSync(PRIVATE, path.join(target, "private_uploads"), { recursive: true });
    console.log("✅ Documentos cifrados copiados →", path.join(target, "private_uploads"));
  }
  fs.writeFileSync(path.join(target, "LEEME.txt"),
    `Copia de MGYJ MARKET del ${now.toLocaleString("es-CO")}\n` +
    `Base: ${DB.database}\n\nRestaurar la base (en una base NUEVA o vacía):\n` +
    `  cd backend && npm run backup:restore -- "${target}" nombre_base_destino\n` +
    `Restaurar imágenes: copia la carpeta uploads/ dentro de backend/ (o de UPLOADS_DIR).\n` +
    `Documentos de vendedores: copia private_uploads/ dentro de backend/; necesitas la misma PAYOUT_ENCRYPTION_KEY.\n`);
  removeOld();
  return target;
}

if (require.main === module) {
  run().catch((err) => {
    console.error("❌ La copia de seguridad falló:", err.message);
    process.exit(1);
  });
}

module.exports = { run };

// Aplica las migraciones ADITIVAS que el backend necesita para arrancar
// (database/10_… y 11_…) sobre la base de
// datos de backend/.env (DB_NAME). Son idempotentes: correrlas de nuevo
// no cambia nada.
//
//   npm run db:migrate
require("dotenv").config({ path: require("path").join(__dirname, "../.env") });
require("../src/config/dbEnv");
const fs = require("fs");
const path = require("path");
const mysql = require("mysql2/promise");

const FILES = ["10_sesiones_login_contraentrega.sql", "11_textos_consentimientos.sql", "12_ubicacion_usuarios.sql", "13_favoritos.sql", "14_envios.sql", "15_dos_pasos.sql", "16_politica_contrasenas.sql", "17_verificacion_vendedores.sql", "18_envio_por_vendedor.sql", "19_variantes.sql", "20_preguntas_productos.sql", "21_cancelaciones.sql", "22_cupones.sql", "23_registro_admin.sql", "24_whatsapp.sql", "25_categorias_vendedor.sql", "26_codigo_registro.sql", "27_cotizacion_envia.sql"];

async function run(database = process.env.DB_NAME || "mgyj_market") {
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || "localhost",
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "",
    database,
    multipleStatements: true,
    charset: "utf8mb4",
  });
  try {
    for (const file of FILES) {
      // Los scripts traen "USE mgyj_market_db;" para quien los corre a
      // mano; aquí se ejecutan sobre la base configurada.
      const sql = fs.readFileSync(path.join(__dirname, "../database", file), "utf8").replace(/^\s*USE\s+[^;]+;\s*$/gim, "");
      await conn.query(sql);
      console.log(`✅ ${file} aplicado en ${database}`);
    }
  } finally {
    await conn.end();
  }
}

if (require.main === module) {
  run().catch((err) => {
    console.error("❌ No se pudo aplicar la migración:", err.message);
    process.exit(1);
  });
}

module.exports = { run };

const mysql = require("mysql2/promise");
require("dotenv").config();
require("./dbEnv"); // MYSQL_URL / DATABASE_URL de los hostings

// Pool de conexiones MySQL (mysql2 con soporte de promesas),
// tal como recomienda la guía. Todo el resto de la app pide
// conexiones a este pool, nunca abre conexiones sueltas.
const pool = mysql.createPool({
  host: process.env.DB_HOST || "localhost",
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "",
  database: process.env.DB_NAME || "mgyj_market",
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  dateStrings: true,
  // Sin esto, mysql2 puede negociar un charset que no es utf8mb4 con
  // algunos servidores MySQL, y las tildes/ñ salen como "??" en
  // selects que vienen de catálogos (tipos de documento, etc).
  charset: "utf8mb4",
  // Si el navegador pasa un rato sin pedirle nada al backend (por
  // ejemplo, mientras el comprador está en la página de Wompi), las
  // conexiones del pool quedan inactivas. Muchos MySQL locales (XAMPP
  // incluido) las cierran solas pasado un rato corto de inactividad
  // (wait_timeout); sin esto, la siguiente consulta usa una conexión
  // ya muerta y falla hasta que el pool se da cuenta y la reemplaza
  // — que es justo el "se apaga la base de datos un rato" que ves al
  // volver de Wompi. El keep-alive manda un ping periódico para que
  // esas conexiones nunca lleguen a quedar inactivas tanto tiempo.
  enableKeepAlive: true,
  keepAliveInitialDelay: 10000,
});

// Red de seguridad: si de todos modos una conexión se cae mientras
// está inactiva en el pool (red inestable, MySQL reiniciado, etc.),
// que quede un registro claro en la consola en vez de fallar en
// silencio la próxima vez que se use.
pool.on("connection", (connection) => {
  connection.on("error", (err) => {
    console.error("⚠️  Conexión MySQL perdida dentro del pool:", err.code || err.message);
  });
});

module.exports = pool;

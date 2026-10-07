const pool = require("../config/database");

// Registro de consentimientos (tabla user_consents, migración 11): quién
// aceptó qué documento, en qué versión, cuándo y desde qué IP. `db` puede
// ser una conexión con transacción abierta.
async function record({ userId, type, version, ip = null, referenceId = null }, db = pool) {
  await db.query(
    `INSERT INTO user_consents (cons_user_id, cons_type, cons_version, cons_reference_id, cons_ip) VALUES (?, ?, ?, ?, ?)`,
    [userId, type, version, referenceId, ip ? String(ip).slice(0, 45) : null]
  );
}

async function listForUser(userId) {
  const [rows] = await pool.query(
    `SELECT cons_type AS type, cons_version AS version, cons_reference_id AS referenceId, cons_created_at AS acceptedAt
     FROM user_consents WHERE cons_user_id = ? ORDER BY cons_id DESC`,
    [userId]
  );
  return rows;
}

module.exports = { record, listForUser };

const pool = require("../config/database");

// Acepta el nombre de usuario O el correo del usuario.
async function getAccessByUsername(identifier) {
  const [rows] = await pool.query(
    `SELECT a.acce_id, a.acce_user_id, a.acce_username, a.acce_password_hash,
            a.acce_failed_attempts, a.acce_locked_until
     FROM accesses a
     JOIN users u ON u.user_id = a.acce_user_id
     WHERE a.acce_username = ? OR u.user_email = ?
     LIMIT 1`,
    [identifier, identifier]
  );
  return rows[0] || null;
}

async function usernameExists(username) {
  const [rows] = await pool.query(`SELECT 1 FROM accesses WHERE acce_username = ? LIMIT 1`, [username]);
  return rows.length > 0;
}

async function getAccessByUserId(userId) {
  const [rows] = await pool.query(
    `SELECT acce_id, acce_user_id, acce_password_hash FROM accesses WHERE acce_user_id = ? LIMIT 1`,
    [userId]
  );
  return rows[0] || null;
}

// Historial (política de contraseñas): hash actual + los anteriores,
// para no permitir repetir las últimas HISTORY_SIZE.
const { HISTORY_SIZE } = require("../utils/passwordPolicy");
function parseHistory(text) {
  try { const a = JSON.parse(text || "[]"); return Array.isArray(a) ? a : []; } catch { return []; }
}
async function recentPasswordHashes(userId) {
  const [[row]] = await pool.query(
    `SELECT acce_password_hash, acce_password_history FROM accesses WHERE acce_user_id = ? LIMIT 1`,
    [userId]
  );
  if (!row) return [];
  return [row.acce_password_hash, ...parseHistory(row.acce_password_history)].slice(0, HISTORY_SIZE);
}
// Lee el hash vigente (con bloqueo) y lo pasa al historial.
async function nextHistory(conn, userId) {
  const [[row]] = await conn.query(
    `SELECT acce_password_hash, acce_password_history FROM accesses WHERE acce_user_id = ? FOR UPDATE`,
    [userId]
  );
  if (!row) return "[]";
  return JSON.stringify([row.acce_password_hash, ...parseHistory(row.acce_password_history)].slice(0, HISTORY_SIZE - 1));
}

// Cambia la contraseña e incrementa la versión de sesión: todos los JWT
// emitidos antes quedan inválidos (hay que iniciar sesión de nuevo).
async function updatePasswordHash(userId, passwordHash) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const history = await nextHistory(conn, userId);
    await conn.query(
      `UPDATE accesses SET acce_password_hash = ?, acce_password_changed_at = NOW(),
              acce_token_version = acce_token_version + 1, acce_password_history = ?
       WHERE acce_user_id = ?`,
      [passwordHash, history, userId]
    );
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

// Dueño de un enlace de recuperación vigente (para aplicar la política
// de contraseñas con sus datos). null si el enlace no sirve.
async function recoveryUserId(tokenHash) {
  const [rows] = await pool.query(
    `SELECT pasr_user_id FROM password_recoveries
     WHERE pasr_token = ? AND pasr_is_active = 1 AND pasr_used_at IS NULL AND pasr_expires_at > NOW(6) LIMIT 1`,
    [tokenHash]
  );
  return rows[0]?.pasr_user_id ?? null;
}

// En la base se guarda el HASH del token, nunca el token: quien lea la
// tabla no puede usarlo para cambiar una contraseña. Pedir uno nuevo
// anula los anteriores del mismo usuario.
async function createPasswordRecovery(userId, tokenHash, minutes) {
  await pool.query(`UPDATE password_recoveries SET pasr_is_active = 0 WHERE pasr_user_id = ? AND pasr_is_active = 1`, [userId]);
  await pool.query(
    `INSERT INTO password_recoveries (pasr_user_id, pasr_token, pasr_expires_at)
     VALUES (?, ?, DATE_ADD(NOW(6), INTERVAL ? MINUTE))`,
    [userId, tokenHash, minutes]
  );
}

// Estado de un token de recuperación (por su hash):
//   VALID | INVALID (no existe) | USED (ya se usó o lo reemplazó uno
//   más nuevo) | EXPIRED (venció)
function recoveryState(row) {
  if (!row) return "INVALID";
  if (row.pasr_used_at || !Number(row.pasr_is_active)) return "USED";
  if (Number(row.expired)) return "EXPIRED";
  return "VALID";
}

async function inspectRecoveryToken(tokenHash) {
  const [rows] = await pool.query(
    `SELECT pasr_id, pasr_used_at, pasr_is_active, (pasr_expires_at <= NOW(6)) AS expired
     FROM password_recoveries WHERE pasr_token = ? LIMIT 1`,
    [tokenHash]
  );
  return recoveryState(rows[0]);
}

// Canjea el token (un solo uso) y cambia la contraseña en la misma
// transacción: incrementa la versión de sesión (cierra todas las
// sesiones), reinicia los intentos fallidos y levanta el modo protegido.
// Devuelve "OK" o el motivo del rechazo (INVALID | USED | EXPIRED).
async function resetPasswordWithToken(tokenHash, passwordHash) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.query(
      `SELECT pasr_id, pasr_user_id, pasr_used_at, pasr_is_active, (pasr_expires_at <= NOW(6)) AS expired
       FROM password_recoveries WHERE pasr_token = ? LIMIT 1 FOR UPDATE`,
      [tokenHash]
    );
    const state = recoveryState(rows[0]);
    if (state !== "VALID") {
      await conn.commit();
      return state;
    }
    const history = await nextHistory(conn, rows[0].pasr_user_id);
    await conn.query(
      `UPDATE accesses SET acce_password_hash = ?, acce_password_changed_at = NOW(),
              acce_token_version = acce_token_version + 1,
              acce_failed_attempts = 0, acce_locked_until = NULL, acce_password_history = ?
       WHERE acce_user_id = ?`,
      [passwordHash, history, rows[0].pasr_user_id]
    );
    await conn.query(`UPDATE password_recoveries SET pasr_used_at = NOW(6), pasr_is_active = 0 WHERE pasr_id = ?`, [rows[0].pasr_id]);
    // Cualquier otro enlace pendiente del mismo usuario deja de servir.
    await conn.query(
      `UPDATE password_recoveries SET pasr_is_active = 0 WHERE pasr_user_id = ? AND pasr_is_active = 1`,
      [rows[0].pasr_user_id]
    );
    await conn.commit();
    return "OK";
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

module.exports = {
  recentPasswordHashes, recoveryUserId,
  usernameExists,
  getAccessByUsername,
  getAccessByUserId,
  updatePasswordHash,
  createPasswordRecovery,
  inspectRecoveryToken,
  resetPasswordWithToken,
};

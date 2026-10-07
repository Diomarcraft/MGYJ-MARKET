const crypto = require("crypto");
const pool = require("../config/database");

// ============================================================
// Protección del inicio de sesión contra fuerza bruta, credential
// stuffing y bloqueos provocados ("account lockout").
//
// Antes: 5 contraseñas malas desde CUALQUIER lugar bloqueaban la cuenta
// 15 minutos, así que cualquiera podía dejar sin acceso a otra persona.
// Ahora se combinan cuatro controles (tabla login_attempts, migración 10):
//
//  1. IP + cuenta: 5 fallos en 15 min desde una IP contra una cuenta
//     bloquean SOLO a esa IP para esa cuenta. El dueño, desde su
//     conexión, sigue entrando.
//  2. IP: 50 fallos en 1 hora desde una IP (contra cualquier cuenta,
//     existan o no) bloquean esa IP: frena el credential stuffing.
//  3. Cuenta: 20 fallos en 15 min en total (ataque distribuido desde
//     muchas IPs) ponen la cuenta en "modo protegido": solo pueden
//     entrar las IPs desde las que el dueño ya inició sesión antes
//     (IPs de confianza, 90 días). Desde una IP nueva hay que esperar
//     o usar "¿Olvidaste tu contraseña?" (restablecerla lo levanta).
//     El modo protegido queda en accesses.acce_locked_until.
//  4. Además, en app.js un límite en memoria por IP (express-rate-limit).
//
// Un inicio exitoso reinicia el contador de la cuenta (acce_failed_attempts)
// y el del par IP + cuenta, y marca esa IP como de confianza. NO levanta
// el modo protegido: si el ataque sigue, las IPs nuevas siguen frenadas.
// ============================================================

const WINDOW_MINUTES = 15;
const PAIR_MAX_FAILURES = 5;
const ACCOUNT_MAX_FAILURES = 20;
const IP_WINDOW_MINUTES = 60;
const IP_MAX_FAILURES = 50;
const TRUSTED_IP_DAYS = 90;
const RETENTION_DAYS = 90;

class LoginBlockedError extends Error {
  constructor(message, status, code, retryAfterSeconds) {
    super(message);
    this.status = status;
    this.code = code;
    this.expose = true;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

// Lo que escribió el usuario (correo o nombre de usuario), normalizado
// y en hash: se cuentan intentos sin guardar el texto.
function identifierHash(identifier) {
  return crypto.createHash("sha256").update(String(identifier || "").trim().toLowerCase()).digest("hex");
}

function normalizeIp(ip) {
  const text = String(ip || "unknown");
  return (text.startsWith("::ffff:") ? text.slice(7) : text).slice(0, 45);
}

async function countFailuresByIp(ip) {
  const [[row]] = await pool.query(
    `SELECT COUNT(*) AS c FROM login_attempts
     WHERE lgat_ip = ? AND lgat_success = 0 AND lgat_created_at > NOW(6) - INTERVAL ? MINUTE`,
    [ip, IP_WINDOW_MINUTES]
  );
  return Number(row.c);
}

// Fallos del par IP + cuenta desde el último éxito de ese par.
async function countPairFailures(idHash, ip) {
  const [[row]] = await pool.query(
    `SELECT COUNT(*) AS c FROM login_attempts
     WHERE lgat_identifier_hash = ? AND lgat_ip = ? AND lgat_success = 0
       AND lgat_created_at > NOW(6) - INTERVAL ? MINUTE
       AND lgat_created_at > COALESCE(
         (SELECT MAX(s.lgat_created_at) FROM login_attempts s
          WHERE s.lgat_identifier_hash = ? AND s.lgat_ip = ? AND s.lgat_success = 1),
         '1000-01-01')`,
    [idHash, ip, WINDOW_MINUTES, idHash, ip]
  );
  return Number(row.c);
}

async function countAccountFailures(acceId) {
  const [[row]] = await pool.query(
    `SELECT COUNT(*) AS c FROM login_attempts
     WHERE lgat_acce_id = ? AND lgat_success = 0 AND lgat_created_at > NOW(6) - INTERVAL ? MINUTE`,
    [acceId, WINDOW_MINUTES]
  );
  return Number(row.c);
}

// ¿El dueño ya inició sesión antes desde esta IP?
async function isTrustedIp(acceId, ip) {
  const [rows] = await pool.query(
    `SELECT 1 FROM login_attempts
     WHERE lgat_acce_id = ? AND lgat_ip = ? AND lgat_success = 1 AND lgat_created_at > NOW(6) - INTERVAL ? DAY
     LIMIT 1`,
    [acceId, ip, TRUSTED_IP_DAYS]
  );
  return rows.length > 0;
}

function isProtected(access) {
  return !!access?.acce_locked_until && new Date(String(access.acce_locked_until).replace(" ", "T")).getTime() > Date.now();
}

/**
 * Se llama ANTES de comparar la contraseña. Lanza LoginBlockedError si
 * este intento no debe procesarse. `access` es null si la cuenta no existe.
 */
async function assertCanAttempt({ identifier, ip, access }) {
  const cleanIp = normalizeIp(ip);
  if ((await countFailuresByIp(cleanIp)) >= IP_MAX_FAILURES) {
    throw new LoginBlockedError(
      "Demasiados intentos fallidos desde tu conexión. Intenta de nuevo en una hora.",
      429, "IP_BLOCKED", IP_WINDOW_MINUTES * 60
    );
  }
  if ((await countPairFailures(identifierHash(identifier), cleanIp)) >= PAIR_MAX_FAILURES) {
    throw new LoginBlockedError(
      `Demasiados intentos fallidos para esta cuenta desde tu conexión. Intenta de nuevo en ${WINDOW_MINUTES} minutos o usa "¿Olvidaste tu contraseña?".`,
      429, "PAIR_BLOCKED", WINDOW_MINUTES * 60
    );
  }
  if (access && isProtected(access) && !(await isTrustedIp(access.acce_id, cleanIp))) {
    throw new LoginBlockedError(
      "Por seguridad, esta cuenta no admite inicios de sesión desde dispositivos nuevos por unos minutos (recibió muchos intentos fallidos). Intenta más tarde desde este dispositivo, entra desde uno que ya hayas usado, o restablece tu contraseña con \"¿Olvidaste tu contraseña?\".",
      423, "ACCOUNT_PROTECTED", WINDOW_MINUTES * 60
    );
  }
}

async function recordFailure({ identifier, ip, access }) {
  const cleanIp = normalizeIp(ip);
  await pool.query(
    `INSERT INTO login_attempts (lgat_acce_id, lgat_identifier_hash, lgat_ip, lgat_success) VALUES (?, ?, ?, 0)`,
    [access ? access.acce_id : null, identifierHash(identifier), cleanIp]
  );
  if (!access) return;
  await pool.query(`UPDATE accesses SET acce_failed_attempts = acce_failed_attempts + 1 WHERE acce_id = ?`, [access.acce_id]);
  // Ataque distribuido: la cuenta entra (o sigue) en modo protegido.
  if ((await countAccountFailures(access.acce_id)) >= ACCOUNT_MAX_FAILURES) {
    await pool.query(
      `UPDATE accesses SET acce_locked_until = DATE_ADD(NOW(6), INTERVAL ? MINUTE) WHERE acce_id = ?`,
      [WINDOW_MINUTES, access.acce_id]
    );
  }
}

async function recordSuccess({ identifier, ip, access }) {
  await pool.query(
    `INSERT INTO login_attempts (lgat_acce_id, lgat_identifier_hash, lgat_ip, lgat_success) VALUES (?, ?, ?, 1)`,
    [access.acce_id, identifierHash(identifier), normalizeIp(ip)]
  );
  await pool.query(
    `UPDATE accesses SET acce_failed_attempts = 0, acce_last_login_at = NOW() WHERE acce_id = ?`,
    [access.acce_id]
  );
}

// Borra intentos viejos (se llama periódicamente desde reconcile.service).
async function purgeOld() {
  const [result] = await pool.query(
    `DELETE FROM login_attempts WHERE lgat_created_at < NOW(6) - INTERVAL ? DAY LIMIT 5000`,
    [RETENTION_DAYS]
  );
  return result.affectedRows;
}

module.exports = {
  LoginBlockedError,
  assertCanAttempt,
  recordFailure,
  recordSuccess,
  purgeOld,
  identifierHash,
  WINDOW_MINUTES,
  PAIR_MAX_FAILURES,
  ACCOUNT_MAX_FAILURES,
  IP_MAX_FAILURES,
};

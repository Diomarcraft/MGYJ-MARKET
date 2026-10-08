const crypto = require("crypto");
const pool = require("../config/database");
const totp = require("../utils/totp");
const secureField = require("../utils/secureField");

// ============================================================
// Verificación en dos pasos (TOTP). Flujo:
//   1. setup: se genera un secreto (aún inactivo) y un QR.
//   2. enable: la persona escribe el código de su app → queda activa y
//      recibe 8 códigos de respaldo (por si pierde el celular).
//   3. login: tras la contraseña se pide el código (o uno de respaldo).
// ============================================================

const sha256 = (t) => crypto.createHash("sha256").update(String(t)).digest("hex");
const normalizeRecovery = (c) => String(c || "").toLowerCase().replace(/[^a-f0-9]/g, "");

async function getState(userId) {
  const [[row]] = await pool.query(
    `SELECT acce_totp_secret, acce_totp_enabled, acce_totp_last_step, acce_totp_recovery
     FROM accesses WHERE acce_user_id = ? LIMIT 1`,
    [userId]
  );
  if (!row) return null;
  let recovery = [];
  try { recovery = JSON.parse(row.acce_totp_recovery || "[]"); } catch { recovery = []; }
  return {
    enabled: !!row.acce_totp_enabled,
    secret: row.acce_totp_secret ? secureField.decrypt(row.acce_totp_secret) : null,
    lastStep: row.acce_totp_last_step === null ? null : Number(row.acce_totp_last_step),
    recovery,
  };
}

const isEnabled = async (userId) => !!(await getState(userId))?.enabled;

async function startSetup(userId) {
  if (!secureField.isAvailable()) {
    const err = new Error("Falta PAYOUT_ENCRYPTION_KEY en backend/.env (se usa para cifrar el secreto de la verificación en dos pasos).");
    err.status = 503;
    err.expose = true;
    throw err;
  }
  const secret = totp.generateSecret();
  await pool.query(
    `UPDATE accesses SET acce_totp_secret = ?, acce_totp_enabled = 0, acce_totp_last_step = NULL, acce_totp_recovery = NULL
     WHERE acce_user_id = ?`,
    [secureField.encrypt(secret), userId]
  );
  return secret;
}

// Verifica un código de la app (sin reuso) o, si se permite, uno de respaldo.
async function checkCode(userId, code, { allowRecovery = true } = {}) {
  const st = await getState(userId);
  if (!st?.secret) return false;
  const step = totp.verify(st.secret, code, { afterStep: st.lastStep });
  if (step !== null) {
    // Condición en el UPDATE: dos peticiones simultáneas con el mismo código no pasan ambas.
    const [r] = await pool.query(
      `UPDATE accesses SET acce_totp_last_step = ?
       WHERE acce_user_id = ? AND (acce_totp_last_step IS NULL OR acce_totp_last_step < ?)`,
      [step, userId, step]
    );
    return r.affectedRows === 1;
  }
  if (!allowRecovery || !st.enabled) return false;
  const h = sha256(normalizeRecovery(code));
  if (normalizeRecovery(code).length !== 10 || !st.recovery.includes(h)) return false;
  const rest = st.recovery.filter((x) => x !== h);
  await pool.query(`UPDATE accesses SET acce_totp_recovery = ? WHERE acce_user_id = ?`, [JSON.stringify(rest), userId]);
  return true;
}

async function enable(userId, code) {
  const st = await getState(userId);
  if (!st?.secret) return { error: "Primero genera el código QR." };
  if (st.enabled) return { error: "La verificación en dos pasos ya está activa." };
  if (!(await checkCode(userId, code, { allowRecovery: false }))) return { error: "El código no es correcto. Revisa la hora de tu celular e intenta con el código nuevo." };
  const codes = Array.from({ length: 8 }, () => crypto.randomBytes(5).toString("hex"));
  await pool.query(
    `UPDATE accesses SET acce_totp_enabled = 1, acce_totp_recovery = ? WHERE acce_user_id = ?`,
    [JSON.stringify(codes.map((c) => sha256(c))), userId]
  );
  return { recoveryCodes: codes.map((c) => `${c.slice(0, 5)}-${c.slice(5)}`) };
}

async function disable(userId) {
  await pool.query(
    `UPDATE accesses SET acce_totp_secret = NULL, acce_totp_enabled = 0, acce_totp_last_step = NULL, acce_totp_recovery = NULL
     WHERE acce_user_id = ?`,
    [userId]
  );
}

const recoveryLeft = async (userId) => (await getState(userId))?.recovery.length || 0;

module.exports = { getState, isEnabled, startSetup, checkCode, enable, disable, recoveryLeft };

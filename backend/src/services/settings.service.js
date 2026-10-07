const pool = require("../config/database");
const finance = require("../config/finance");

// Ajustes de la plataforma que el administrador puede cambiar sin
// tocar el .env (tabla platform_settings, migración 08). Cada cambio
// es una fila nueva; el valor vigente es la más reciente.

const COMMISSION_KEY = "commission_bps";
const MAX_COMMISSION_BPS = 3000; // 30%: tope de seguridad contra errores de digitación

class SettingsError extends Error {
  constructor(message) {
    super(message);
    this.status = 400;
    this.expose = true;
  }
}

// Comisión vigente en puntos básicos. `db` puede ser el pool o una
// conexión con transacción abierta. Si la migración 08 no se ha
// ejecutado o no hay valor guardado, rige PLATFORM_COMMISSION_BPS.
async function getCommissionBps(db = pool) {
  try {
    const [rows] = await db.query(
      `SELECT pset_value FROM platform_settings WHERE pset_key = ? ORDER BY pset_id DESC LIMIT 1`,
      [COMMISSION_KEY]
    );
    const bps = Number(rows[0]?.pset_value);
    if (rows.length && Number.isInteger(bps) && bps >= 0 && bps <= MAX_COMMISSION_BPS) return bps;
  } catch (err) {
    if (err.code !== "ER_NO_SUCH_TABLE") throw err;
  }
  return finance.COMMISSION_BASIS_POINTS;
}

function percentToBps(percent) {
  const n = Number(percent);
  const bps = Math.round(n * 100);
  if (percent === "" || percent === null || !Number.isFinite(n) || Math.abs(n * 100 - bps) > 1e-6) {
    throw new SettingsError("La comisión debe ser un porcentaje con máximo 2 decimales.");
  }
  if (bps < 0 || bps > MAX_COMMISSION_BPS) {
    throw new SettingsError(`La comisión debe estar entre 0% y ${MAX_COMMISSION_BPS / 100}%.`);
  }
  return bps;
}

async function setCommissionPercent(percent, adminId) {
  const bps = percentToBps(percent);
  await pool.query(
    `INSERT INTO platform_settings (pset_key, pset_value, pset_changed_by) VALUES (?, ?, ?)`,
    [COMMISSION_KEY, String(bps), adminId]
  );
  return bps;
}

async function commissionHistory(limit = 20) {
  const [rows] = await pool.query(
    `SELECT s.pset_value, s.pset_created_at, u.user_email
     FROM platform_settings s LEFT JOIN users u ON u.user_id = s.pset_changed_by
     WHERE s.pset_key = ? ORDER BY s.pset_id DESC LIMIT ?`,
    [COMMISSION_KEY, limit]
  );
  return rows.map((r) => ({ percent: Number(r.pset_value) / 100, changedBy: r.user_email, changedAt: r.pset_created_at }));
}

module.exports = { MAX_COMMISSION_BPS, SettingsError, getCommissionBps, percentToBps, setCommissionPercent, commissionHistory };

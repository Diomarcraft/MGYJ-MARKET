// ============================================================
// Código de 6 dígitos que se envía al correo antes de crear la cuenta.
// Comprueba que el correo existe y es de quien se registra.
//
// Se exige cuando hay SMTP configurado (sin correo no se podría enviar).
// REGISTER_EMAIL_CODE=off lo desactiva; =on lo exige siempre.
// ============================================================
const crypto = require("crypto");
const pool = require("../config/database");
const mailer = require("../utils/mailer");

const MINUTOS_VIGENCIA = 15;
const MAX_INTENTOS = 5;
const SEGUNDOS_ENTRE_ENVIOS = 60;

function required() {
  const flag = String(process.env.REGISTER_EMAIL_CODE || "").trim().toLowerCase();
  if (flag === "off" || flag === "false" || flag === "0") return false;
  if (flag === "on" || flag === "true" || flag === "1") return true;
  return mailer.isConfigured();
}

const hash = (email, code) => crypto.createHash("sha256").update(`${email}:${code}`).digest("hex");
const normalize = (email) => String(email || "").trim().toLowerCase();

class CodeError extends Error {
  constructor(message, status, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

// Genera y envía un código nuevo (invalida los anteriores de ese correo).
async function send(rawEmail, name) {
  const email = normalize(rawEmail);
  const [[last]] = await pool.query(
    "SELECT TIMESTAMPDIFF(SECOND, evco_created_at, NOW(6)) AS seg FROM email_verification_codes WHERE evco_email = ? ORDER BY evco_id DESC LIMIT 1",
    [email]
  );
  if (last && Number(last.seg) < SEGUNDOS_ENTRE_ENVIOS) {
    throw new CodeError(`Ya te enviamos un código. Espera ${SEGUNDOS_ENTRE_ENVIOS - Number(last.seg)} segundos para pedir otro.`, 429, "EMAIL_CODE_WAIT");
  }
  const code = String(crypto.randomInt(0, 1000000)).padStart(6, "0");
  await pool.query("DELETE FROM email_verification_codes WHERE evco_email = ?", [email]);
  await pool.query(
    "INSERT INTO email_verification_codes (evco_email, evco_code_hash, evco_expires_at) VALUES (?, ?, DATE_ADD(NOW(6), INTERVAL ? MINUTE))",
    [email, hash(email, code), MINUTOS_VIGENCIA]
  );
  const sent = await require("./emails.service").registerCode({ to: email, name, code, minutes: MINUTOS_VIGENCIA });
  if (!sent) {
    if (process.env.NODE_ENV !== "production" && process.env.NODE_ENV !== "test") {
      console.log(`[registro] (sin correo) código para ${email}: ${code}`);
    }
    if (mailer.isConfigured()) {
      throw new CodeError("No pudimos enviar el correo con el código. Intenta de nuevo en unos minutos; si sigue pasando, escríbenos a mgyjmarket@gmail.com.", 502, "EMAIL_CODE_SEND_FAILED");
    }
  }
}

// Comprueba el código. Lanza CodeError si no sirve; si sirve, lo borra.
async function verify(rawEmail, rawCode) {
  const email = normalize(rawEmail);
  const code = String(rawCode || "").replace(/\D/g, "");
  const [[row]] = await pool.query(
    `SELECT evco_id AS id, evco_code_hash AS h, evco_attempts AS intentos, evco_expires_at > NOW(6) AS vigente
     FROM email_verification_codes WHERE evco_email = ? ORDER BY evco_id DESC LIMIT 1`,
    [email]
  );
  if (!row || !Number(row.vigente)) {
    throw new CodeError("El código venció o no existe. Pide uno nuevo.", 400, "EMAIL_CODE_EXPIRED");
  }
  if (Number(row.intentos) >= MAX_INTENTOS) {
    throw new CodeError("Demasiados intentos con este código. Pide uno nuevo.", 429, "EMAIL_CODE_LOCKED");
  }
  const ok = code.length === 6 && crypto.timingSafeEqual(Buffer.from(row.h, "hex"), Buffer.from(hash(email, code), "hex"));
  if (!ok) {
    await pool.query("UPDATE email_verification_codes SET evco_attempts = evco_attempts + 1 WHERE evco_id = ?", [row.id]);
    const quedan = MAX_INTENTOS - Number(row.intentos) - 1;
    throw new CodeError(
      quedan > 0 ? `Código incorrecto. Te quedan ${quedan} ${quedan === 1 ? "intento" : "intentos"}.` : "Código incorrecto. Pide uno nuevo.",
      400, "EMAIL_CODE_INVALID"
    );
  }
  await pool.query("DELETE FROM email_verification_codes WHERE evco_email = ?", [email]);
}

module.exports = { required, send, verify, CodeError, MINUTOS_VIGENCIA };

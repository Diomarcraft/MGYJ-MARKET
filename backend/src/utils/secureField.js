const crypto = require("crypto");

// Cifrado de campos sensibles en reposo (número de cuenta / celular de
// desembolso) con AES-256-GCM. La llave vive SOLO en el .env
// (PAYOUT_ENCRYPTION_KEY, 32 bytes en hex = 64 caracteres) — si alguien
// obtiene una copia de la base de datos, no ve los números.
//
// Generar una llave:
//   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"

const PREFIX = "v1";

function getKey() {
  const hex = process.env.PAYOUT_ENCRYPTION_KEY || "";
  if (!/^[0-9a-fA-F]{64}$/.test(hex)) return null;
  return Buffer.from(hex, "hex");
}

function isAvailable() {
  return !!getKey();
}

function encrypt(plain) {
  const key = getKey();
  if (!key) throw new Error("PAYOUT_ENCRYPTION_KEY no está configurada (64 caracteres hex).");
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const data = Buffer.concat([cipher.update(String(plain), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [PREFIX, iv.toString("base64"), tag.toString("base64"), data.toString("base64")].join(":");
}

function decrypt(payload) {
  if (!payload) return null;
  const key = getKey();
  if (!key) throw new Error("PAYOUT_ENCRYPTION_KEY no está configurada (64 caracteres hex).");
  const [prefix, ivB64, tagB64, dataB64] = String(payload).split(":");
  if (prefix !== PREFIX) throw new Error("Formato de dato cifrado desconocido.");
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(ivB64, "base64"));
  decipher.setAuthTag(Buffer.from(tagB64, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(dataB64, "base64")), decipher.final()]).toString("utf8");
}

function last4(value) {
  const digits = String(value || "").replace(/\D/g, "");
  return digits.slice(-4);
}

module.exports = { isAvailable, encrypt, decrypt, last4 };

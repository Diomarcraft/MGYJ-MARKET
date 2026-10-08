const jwt = require("jsonwebtoken");
require("dotenv").config();

const PLACEHOLDER = "cambia-esto-por-un-texto-largo-y-aleatorio";

// Sin secreto no se arranca: con un valor por defecto conocido cualquiera
// podría fabricar un token válido (incluso de administrador).
const SECRET = process.env.JWT_SECRET;
if (!SECRET) {
  throw new Error("Falta JWT_SECRET en backend/.env. Genera uno con: node -e \"console.log(require('crypto').randomBytes(48).toString('hex'))\"");
}
if (SECRET === PLACEHOLDER) {
  if (process.env.NODE_ENV === "production") {
    throw new Error("JWT_SECRET sigue con el valor de ejemplo de .env.example. Cámbialo antes de salir a producción.");
  }
  console.warn("⚠️  JWT_SECRET tiene el valor de ejemplo de .env.example. Cámbialo por uno aleatorio.");
}
const EXPIRES_IN = process.env.JWT_EXPIRES_IN || "7d";

function signToken(payload, expiresIn = EXPIRES_IN) {
  return jwt.sign(payload, SECRET, { expiresIn });
}

function verifyToken(token) {
  return jwt.verify(token, SECRET);
}

module.exports = { signToken, verifyToken };

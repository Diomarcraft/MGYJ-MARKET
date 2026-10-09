const crypto = require("crypto");

// ============================================================
// Política de contraseñas de MGYJ MARKET (una sola, para registro,
// cambio desde el perfil y recuperación por correo):
//
//  • 10 caracteres o más (12 para administradores); máximo 72.
//  • Al menos una letra y un número.
//  • No puede ser una contraseña común ("contraseña123", "colombia2024"…).
//  • No puede contener tu correo, usuario, nombre o documento.
//  • No puede repetir un carácter 4 veces seguidas ni ser una secuencia
//    ("aaaa1111", "abcd1234").
//  • No puede ser igual a tus últimas 3 contraseñas (ver auth.model).
//  • Opcional (PASSWORD_BREACH_CHECK=true): se consulta si apareció en
//    filtraciones conocidas (Have I Been Pwned, sin enviar la contraseña:
//    solo los 5 primeros caracteres de su huella SHA-1).
//
// Las cuentas existentes NO se bloquean: al iniciar sesión con una
// contraseña que no cumple se les recomienda cambiarla.
// ============================================================

const MIN_LENGTH = 10;
const MIN_LENGTH_ADMIN = 12;
const MAX_LENGTH = 72; // límite de bcrypt
const HISTORY_SIZE = 3;

// Las más usadas en Colombia y en el mundo (se comparan en minúsculas,
// sin tildes y sin los números/símbolos del final).
const COMMON = new Set([
  "password", "contrasena", "contraseña", "clave", "miclave", "secreto", "qwerty", "qwertyuiop", "asdfgh", "asdfghjkl",
  "zxcvbn", "zxcvbnm", "abc", "abcd", "abcdef", "abcdefg", "abcdefgh", "abcdefghij", "iloveyou", "teamo", "teamomucho",
  "admin", "administrador", "root", "usuario", "user", "login", "welcome", "bienvenido", "hola", "holamundo", "monkey",
  "dragon", "master", "football", "futbol", "baseball", "superman", "batman", "princesa", "princess", "sunshine",
  "colombia", "bogota", "medellin", "cali", "barranquilla", "cucuta", "cartagena", "bucaramanga", "nacional",
  "millonarios", "america", "junior", "santafe", "mgyj", "mgyjmarket", "market", "tienda", "mercado", "compras",
  "jesus", "jesucristo", "dios", "diosesamor", "diosmeama", "amor", "amorcito", "mama", "papa", "familia", "mihijo",
  "mihija", "tequiero", "letmein", "trustno1", "starwars", "pokemon", "naruto", "minecraft", "fortnite", "roblox",
  "samsung", "iphone", "google", "facebook", "instagram", "whatsapp", "nequi", "bancolombia", "davivienda",
  "qazwsx", "qazwsxedc", "passw0rd", "p4ssw0rd", "changeme", "cambiame", "temporal", "prueba", "test", "testing",
  "default", "guest", "invitado", "shadow", "michael", "jordan", "daniel", "andres", "carlos", "juan", "maria",
  "camila", "valentina", "santiago", "sebastian", "alejandro", "gabriel", "miguel", "laura", "sofia", "natalia",
]);

const strip = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

function isSequence(pw) {
  const s = strip(pw).replace(/[^a-z0-9]/g, "");
  if (s.length < 6) return false;
  let asc = 1, desc = 1, best = 1;
  for (let i = 1; i < s.length; i++) {
    const d = s.charCodeAt(i) - s.charCodeAt(i - 1);
    asc = d === 1 ? asc + 1 : 1;
    desc = d === -1 ? desc + 1 : 1;
    best = Math.max(best, asc, desc);
  }
  return best >= Math.ceil(s.length * 0.6);
}

function isCommon(pw) {
  const base = strip(pw).replace(/[^a-zñ]+$/g, "").replace(/^[^a-zñ]+/g, "").replace(/[0@]/g, (c) => (c === "0" ? "o" : "a"));
  const letters = strip(pw).replace(/[^a-z]/g, "");
  return COMMON.has(base) || COMMON.has(letters) || /^(\d)\1+$/.test(pw) || /^\d+$/.test(pw);
}

/**
 * Revisa una contraseña nueva. Devuelve la lista de problemas (vacía = cumple).
 * `user`: { email, username, firstName, lastName, documentNumber, isAdmin }
 */
function check(password, user = {}) {
  const problems = [];
  const pw = typeof password === "string" ? password : "";
  const min = user.isAdmin ? MIN_LENGTH_ADMIN : MIN_LENGTH;
  if (pw.length < min) problems.push(`Usa al menos ${min} caracteres.`);
  if (pw.length > MAX_LENGTH) problems.push(`Usa máximo ${MAX_LENGTH} caracteres.`);
  if (!/[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/.test(pw) || !/\d/.test(pw)) problems.push("Combina letras y números.");
  if (/(.)\1{3,}/.test(pw)) problems.push("No repitas el mismo carácter 4 veces seguidas.");
  if (pw && (isCommon(pw) || isSequence(pw))) problems.push("Es una contraseña muy común o fácil de adivinar.");

  const lower = strip(pw);
  const personal = [
    strip(user.email).split("@")[0],
    strip(user.username),
    ...strip(user.firstName).split(/\s+/),
    ...strip(user.lastName).split(/\s+/),
    strip(user.documentNumber),
  ].filter((p) => p && p.length >= 4);
  if (personal.some((p) => lower.includes(p))) problems.push("No uses tu nombre, correo, usuario ni documento.");
  return problems;
}

// Mensaje único para mostrar (el primero que falla, que es el más útil).
function firstProblem(password, user) {
  return check(password, user)[0] || null;
}

// ¿Apareció en filtraciones? k-anonimato: solo viajan 5 caracteres del hash.
async function isBreached(password) {
  if (process.env.PASSWORD_BREACH_CHECK !== "true") return false;
  const sha = crypto.createHash("sha1").update(password).digest("hex").toUpperCase();
  try {
    const res = await fetch(`https://api.pwnedpasswords.com/range/${sha.slice(0, 5)}`, {
      headers: { "Add-Padding": "true", "User-Agent": "MGYJ-MARKET" },
      signal: AbortSignal.timeout(2500),
    });
    if (!res.ok) return false;
    const body = await res.text();
    return body.split("\n").some((line) => {
      const [suffix, count] = line.trim().split(":");
      return suffix === sha.slice(5) && Number(count) > 0;
    });
  } catch {
    return false; // si el servicio no responde, no se bloquea a la persona
  }
}

// Revisión completa (incluye filtraciones). Devuelve el problema o null.
async function validate(password, user) {
  const p = firstProblem(password, user);
  if (p) return p;
  if (await isBreached(password)) return "Esta contraseña apareció en filtraciones de datos de otros sitios. Elige otra.";
  return null;
}

module.exports = { check, firstProblem, validate, isBreached, MIN_LENGTH, MIN_LENGTH_ADMIN, MAX_LENGTH, HISTORY_SIZE };

const passwordPolicy = require("../utils/passwordPolicy");
const { resolveCity } = require("../utils/colombia");

function isEmail(v) {
  return typeof v === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
}

const str = (v) => (v === undefined || v === null ? "" : String(v).trim());

// Devuelve un objeto { campo: "mensaje" }. Vacío = todo válido.
// Acepta el formato nuevo (firstName, lastName, documentTypeId, ...) y,
// por compatibilidad, el antiguo (nombre).
function validateRegister(body) {
  const errors = {};

  const hasSplitName = str(body.firstName) || str(body.lastName);
  if (hasSplitName) {
    if (!str(body.firstName)) errors.firstName = "Escribe los nombres.";
    if (!str(body.lastName)) errors.lastName = "Escribe los apellidos.";
  } else if (!str(body.nombre)) {
    errors.firstName = "Escribe los nombres.";
  }

  if (!str(body.documentTypeId)) errors.documentTypeId = "Selecciona el tipo de documento.";
  const doc = str(body.documentNumber);
  if (doc.length < 3 || doc.length > 30 || !/^[A-Za-z0-9]+$/.test(doc)) {
    errors.documentNumber = "Usa entre 3 y 30 letras o números.";
  }

  if (!isEmail(body.email)) errors.email = "Escribe un correo válido.";

  // Teléfono obligatorio: se usa para coordinar entregas y reclamos.
  const phone = str(body.telefono ?? body.phoneNumber);
  const phoneDigits = phone.replace(/\D/g, "");
  if (!phone) errors.phoneNumber = "Escribe tu número de teléfono.";
  else if (!/^[0-9+\-\s()]{7,20}$/.test(phone) || phoneDigits.length < 7 || phoneDigits.length > 15) {
    errors.phoneNumber = "Usa un teléfono válido (por ejemplo 300 123 4567).";
  }

  // Ubicación: departamento + municipio de la lista oficial (DANE) y dirección.
  if (!str(body.departmentCode)) errors.departmentCode = "Selecciona tu departamento.";
  else if (!resolveCity(body.departmentCode, body.cityCode)) errors.cityCode = "Selecciona tu ciudad o municipio.";
  const address = str(body.address);
  if (address.length < 5 || address.length > 200) errors.address = "Escribe tu dirección (por ejemplo: Calle 10 # 20-30, apto 401).";

  // Sexo y género son opcionales: no se necesitan para comprar ni vender
  // (minimización de datos, Ley 1581 de 2012).

  const username = str(body.username);
  if (username.length < 4 || username.length > 50 || !/^[A-Za-z0-9._-]+$/.test(username)) {
    errors.username = "Usa 4 a 50 caracteres: letras, números, punto, guion o guion bajo.";
  }

  const passwordProblem = passwordPolicy.firstProblem(String(body.password || ""), {
    email: body.email, username: body.username, firstName: body.firstName || body.nombre, lastName: body.lastName,
    documentNumber: body.documentNumber,
  });
  if (!body.password) {
    errors.password = "La contraseña es obligatoria.";
  } else if (passwordProblem) {
    errors.password = passwordProblem;
  } else if (body.confirmPassword !== body.password) {
    errors.confirmPassword = "Las contraseñas no coinciden.";
  }

  if (!["comprador", "vendedor"].includes(body.rol)) errors.rol = "Elige cómo quieres usar MGYJ MARKET.";

  // Consentimiento EXPLÍCITO: la casilla debe venir marcada (true), no se asume.
  if (body.acceptTerms !== true) {
    errors.acceptTerms = "Debes aceptar los Términos y condiciones y autorizar el tratamiento de tus datos según la Política de privacidad.";
  }

  if (body.rol === "vendedor" && body.isCompany) {
    if (!str(body.companyName)) errors.companyName = "Escribe el nombre de la empresa.";
    const rut = str(body.companyRut);
    if (!/^[0-9.\-]{1,14}[0-9kK]$/.test(rut) || rut.replace(/[^0-9kK]/g, "").length < 7) {
      errors.companyRut = "Escribe un NIT válido, por ejemplo 900.123.456-7.";
    }
  }

  return errors;
}

function validateLogin(body) {
  const errors = [];
  if (!str(body.email)) errors.push("Escribe tu correo o nombre de usuario.");
  if (!body.password) errors.push("La contraseña es obligatoria.");
  return errors;
}

module.exports = { isEmail, validateRegister, validateLogin };

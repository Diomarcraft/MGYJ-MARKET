const { data, resolveCity } = require("./colombia");

// Validación de los datos de entrega del checkout. El vendedor necesita
// una dirección que una transportadora pueda encontrar y un celular al
// que llamar; antes se aceptaba cualquier texto ("asdgrfg").

const strip = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

// Celular colombiano (3XX XXX XXXX) o fijo nacional (60X XXX XXXX), con o sin +57.
function normalizePhone(raw) {
  let d = String(raw || "").replace(/[\s().-]/g, "");
  if (d.startsWith("+57")) d = d.slice(3);
  else if (d.startsWith("57") && d.length === 12) d = d.slice(2);
  if (!/^\d{10}$/.test(d) || !/^(3\d|60)/.test(d)) return null;
  return `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}`;
}

function addressProblem(raw) {
  const a = String(raw || "").trim().replace(/\s+/g, " ");
  if (a.length < 8) return "Escribe la dirección completa (por ejemplo: Calle 10 # 20-30, apto 401).";
  if (a.length > 150) return "La dirección es muy larga (máximo 150 caracteres).";
  if (!/\d/.test(a) || !/[a-zA-ZÁÉÍÓÚÑáéíóúñ]/.test(a)) return "La dirección debe tener la calle o carrera y su número (ej.: Carrera 7 # 45-12).";
  if (a.split(" ").length < 2) return "Separa la vía y el número (ej.: Calle 10 # 20-30).";
  if (/(.)\1{3,}/.test(a)) return "Revisa la dirección: parece mal escrita.";
  return null;
}

// Municipio por código DANE (lo que envía la app) o, si no llega, por nombre.
function resolvePlace({ departmentCode, cityCode, region, city }) {
  if (cityCode) return resolveCity(departmentCode || String(cityCode).slice(0, 2), cityCode);
  const dep = data.departments.find((d) => strip(d.name) === strip(region));
  const town = dep?.cities.find((c) => strip(c.name) === strip(city));
  return dep && town ? { department: dep.name, departmentCode: dep.code, city: town.name, cityCode: town.code } : null;
}

/** Devuelve { fields } con errores, o { value } con los datos limpios. */
function validateDelivery(body = {}) {
  const fields = {};
  const addrErr = addressProblem(body.address);
  if (addrErr) fields.address = addrErr;
  const place = resolvePlace(body);
  if (!place) fields.city = "Elige el departamento y el municipio de entrega de la lista.";
  const phone = normalizePhone(body.phone);
  if (!phone) fields.phone = "Escribe un celular colombiano de 10 dígitos (ej.: 300 123 4567).";
  if (Object.keys(fields).length) return { fields };
  return {
    value: {
      address: String(body.address).trim().replace(/\s+/g, " "),
      city: place.city,
      region: place.department,
      cityCode: place.cityCode,
      phone,
    },
  };
}

module.exports = { validateDelivery, normalizePhone, addressProblem };

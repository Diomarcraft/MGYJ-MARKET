// Departamentos y municipios de Colombia (DIVIPOLA del DANE, en
// src/data/colombia.json). Se usa para validar en el servidor lo que el
// usuario elige en las listas del registro y del perfil.
const data = require("../data/colombia.json");

const byCity = new Map();
for (const d of data.departments) {
  for (const c of d.cities) byCity.set(c.code, { department: d.name, departmentCode: d.code, city: c.name, cityCode: c.code });
}

// Devuelve { department, departmentCode, city, cityCode } o null si el
// municipio no existe o no pertenece a ese departamento.
function resolveCity(departmentCode, cityCode) {
  const hit = byCity.get(String(cityCode || ""));
  if (!hit || hit.departmentCode !== String(departmentCode || "")) return null;
  return hit;
}

module.exports = { data, resolveCity };

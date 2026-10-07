// Especificaciones técnicas de un producto: pares { label, value }
// ("Marca" → "Lenovo"). Se guardan como array JSON en
// products.prod_specifications. Este módulo es la ÚNICA fuente de
// reglas para validarlas, así crear y editar se comportan igual.

const MAX_SPECIFICATIONS = 10;
const MAX_LABEL_LENGTH = 60;
const MAX_VALUE_LENGTH = 120;

class SpecificationError extends Error {
  constructor(message) {
    super(message);
    this.status = 400;
    this.expose = true;
  }
}

function clean(text) {
  return typeof text === "string" || typeof text === "number" ? String(text).trim() : "";
}

// Valida lo que manda el formulario (crear/editar). Reglas:
// - Filas totalmente vacías se ignoran (el formulario siempre deja una).
// - Una fila con solo nombre o solo valor es un error explícito: antes
//   se descartaba en silencio y por eso "desaparecían" especificaciones.
// - Máximo 10. Nunca se recorta en silencio: si llegan 11, es un error.
function sanitizeSpecifications(input) {
  if (input === undefined || input === null) return [];
  if (!Array.isArray(input)) throw new SpecificationError("Las especificaciones deben enviarse como una lista.");

  const result = [];
  input.forEach((raw, index) => {
    const label = clean(raw?.label);
    const value = clean(raw?.value);
    if (!label && !value) return;
    if (!label || !value) {
      throw new SpecificationError(
        `La especificación #${index + 1} está incompleta: cada especificación necesita un nombre (ej: RAM) y un valor (ej: 16 GB).`
      );
    }
    if (label.length > MAX_LABEL_LENGTH) {
      throw new SpecificationError(`El nombre de la especificación #${index + 1} supera ${MAX_LABEL_LENGTH} caracteres.`);
    }
    if (value.length > MAX_VALUE_LENGTH) {
      throw new SpecificationError(`El valor de la especificación #${index + 1} supera ${MAX_VALUE_LENGTH} caracteres.`);
    }
    result.push({ label, value });
  });

  if (result.length > MAX_SPECIFICATIONS) {
    throw new SpecificationError(`Un producto puede tener máximo ${MAX_SPECIFICATIONS} especificaciones técnicas (enviaste ${result.length}).`);
  }
  return result;
}

// Lee lo que hay guardado en la base. mysql2 puede entregar la columna
// JSON ya convertida (array) o como texto. Nunca inventa
// especificaciones: solo devuelve pares con nombre y valor.
function parseStoredSpecifications(raw) {
  let parsed = raw;
  try {
    if (typeof raw === "string") parsed = raw.trim() ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  return parsed
    .map((s) => ({ label: clean(s?.label ?? s?.name ?? s?.key), value: clean(s?.value) }))
    .filter((s) => s.label && s.value);
}

module.exports = {
  MAX_SPECIFICATIONS,
  MAX_LABEL_LENGTH,
  MAX_VALUE_LENGTH,
  SpecificationError,
  sanitizeSpecifications,
  parseStoredSpecifications,
};

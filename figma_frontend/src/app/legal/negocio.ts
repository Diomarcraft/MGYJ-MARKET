// ============================================================
// DATOS DEL NEGOCIO — se muestran en el pie de página y en los
// documentos legales. COMPLETA los campos marcados con "[Completar…]"
// ANTES DE PUBLICAR el sitio: la ley colombiana (Ley 1480 de 2011,
// art. 50) exige identificar plenamente al proveedor en comercio
// electrónico.
// ============================================================

export const NEGOCIO = {
  nombreComercial: "MGYJ MARKET",
  razonSocial: "[Completar: razón social o nombre del titular]",
  nit: "[Completar: NIT o cédula del titular]",
  direccion: "[Completar: dirección física]",
  ciudad: "[Completar: ciudad], Colombia",
  telefono: "[Completar: teléfono de contacto]",
  correo: "mgyjmarket@gmail.com",
  // Correo para consultas y reclamos sobre datos personales (puede ser el mismo).
  correoDatos: "mgyjmarket@gmail.com",
  horarioAtencion: "[Completar: horario de atención]",
};

// Fecha de la última actualización de los documentos. Debe coincidir con
// backend/src/config/legal.js (las aceptaciones se guardan con esta versión).
export const VERSION_DOCUMENTOS = "2026-10-05";
export const FECHA_DOCUMENTOS = "5 de octubre de 2026";

const pendiente = (v: string) => v.includes("[Completar");

// El valor si ya está completo; null si sigue con "[Completar…]". Así a los
// clientes nunca se les muestra un texto de relleno.
export const dato = (campo: keyof typeof NEGOCIO): string | null => (pendiente(NEGOCIO[campo]) ? null : NEGOCIO[campo]);

const NOMBRES: Partial<Record<keyof typeof NEGOCIO, string>> = {
  razonSocial: "razón social", nit: "NIT o cédula", direccion: "dirección", ciudad: "ciudad",
  telefono: "teléfono", horarioAtencion: "horario de atención",
};
// Lo que falta completar (lo ve solo el administrador).
export const camposPendientes = (Object.keys(NEGOCIO) as (keyof typeof NEGOCIO)[])
  .filter((k) => pendiente(NEGOCIO[k]))
  .map((k) => NOMBRES[k] || k);
export const datosPendientes = camposPendientes.length > 0;

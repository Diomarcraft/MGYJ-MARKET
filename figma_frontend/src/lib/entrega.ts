// Misma validación de entrega que el servidor (backend/src/utils/entrega.js),
// para mostrar el error junto al campo antes de enviar.

export function telefonoValido(raw: string) {
  let d = raw.replace(/[\s().-]/g, "");
  if (d.startsWith("+57")) d = d.slice(3);
  else if (d.startsWith("57") && d.length === 12) d = d.slice(2);
  return /^\d{10}$/.test(d) && /^(3\d|60)/.test(d);
}

export function problemaDireccion(raw: string): string | null {
  const a = raw.trim().replace(/\s+/g, " ");
  if (a.length < 8) return "Escribe la dirección completa (por ejemplo: Calle 10 # 20-30, apto 401).";
  if (a.length > 150) return "La dirección es muy larga (máximo 150 caracteres).";
  if (!/\d/.test(a) || !/[a-zA-ZÁÉÍÓÚÑáéíóúñ]/.test(a)) return "La dirección debe tener la calle o carrera y su número (ej.: Carrera 7 # 45-12).";
  if (a.split(" ").length < 2) return "Separa la vía y el número (ej.: Calle 10 # 20-30).";
  if (/(.)\1{3,}/.test(a)) return "Revisa la dirección: parece mal escrita.";
  return null;
}

export type ErroresEntrega = Partial<Record<"address" | "city" | "phone", string>>;

export function validarEntrega(d: { address: string; cityCode: string; phone: string }): ErroresEntrega {
  const e: ErroresEntrega = {};
  const dir = problemaDireccion(d.address);
  if (dir) e.address = dir;
  if (!d.cityCode) e.city = "Elige el departamento y el municipio de entrega.";
  if (!telefonoValido(d.phone)) e.phone = "Escribe un celular colombiano de 10 dígitos (ej.: 300 123 4567).";
  return e;
}

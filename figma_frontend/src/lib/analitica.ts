// Estadísticas de visitas con Plausible (https://plausible.io): sin
// cookies, sin datos personales y sin seguimiento entre sitios. Solo se
// activa si al compilar se definió VITE_PLAUSIBLE_DOMAIN (p. ej.
// mgyjmarket.co) y, además, si la persona eligió "Aceptar" en el aviso
// de cookies. Con "Solo esenciales" no se carga nada.
const DOMINIO = import.meta.env.VITE_PLAUSIBLE_DOMAIN as string | undefined;
const HOST = ((import.meta.env.VITE_PLAUSIBLE_HOST as string | undefined) || "https://plausible.io").replace(/\/+$/, "");

export const ANALITICA_ACTIVA = !!DOMINIO;

let cargada = false;

function cargar() {
  if (cargada || !DOMINIO) return;
  cargada = true;
  const s = document.createElement("script");
  s.defer = true;
  s.dataset.domain = DOMINIO;
  s.src = `${HOST}/js/script.js`;
  document.head.appendChild(s);
}

// Plausible deja de contar en este navegador si existe esta marca.
function pausar(pausa: boolean) {
  try {
    if (pausa) localStorage.setItem("plausible_ignore", "true");
    else localStorage.removeItem("plausible_ignore");
  } catch { /* sin almacenamiento */ }
}

export function aplicarConsentimientoAnalitica(acepta: boolean) {
  if (!ANALITICA_ACTIVA) return;
  pausar(!acepta);
  if (acepta) cargar();
}

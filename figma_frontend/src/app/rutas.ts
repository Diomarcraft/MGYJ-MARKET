// ============================================================
// Direcciones (URL) de cada pantalla. La app sigue usando nombres de
// vista internos ("producto-12", "mis-compras"…); aquí se traducen a
// direcciones reales (/producto/12, /mis-compras) para que funcionen el
// botón "Atrás", recargar la página, compartir enlaces y Google.
// ============================================================

const ESTATICAS: Record<string, string> = {
  catalogo: "/",
  dashboard: "/",
  login: "/login",
  registro: "/registro",
  "recuperar-password": "/recuperar-contrasena",
  perfil: "/perfil",
  mensajes: "/mensajes",
  admin: "/admin",
  "mis-estadisticas": "/mis-estadisticas",
  billetera: "/billetera",
  favoritos: "/favoritos",
  "mis-compras": "/mis-compras",
  "mis-ventas": "/mis-ventas",
  notificaciones: "/notificaciones",
  carrito: "/carrito",
  checkout: "/checkout",
  "publicar-producto": "/publicar",
  "mis-productos": "/mis-productos",
  "legal-terminos": "/terminos",
  "legal-privacidad": "/privacidad",
  "legal-cookies": "/cookies",
  "legal-reembolsos": "/reembolsos",
};

const DINAMICAS: [string, string][] = [
  ["mensajes-producto-", "/mensajes/producto/"],
  ["editar-producto-", "/editar-producto/"],
  ["producto-", "/producto/"],
  ["vendedor-", "/vendedor/"],
];

const POR_RUTA: Record<string, string> = Object.fromEntries(
  Object.entries(ESTATICAS).filter(([v]) => v !== "dashboard").map(([v, p]) => [p, v])
);

export function viewToPath(view: string): string {
  if (ESTATICAS[view]) return ESTATICAS[view];
  for (const [prefijo, ruta] of DINAMICAS) {
    if (view.startsWith(prefijo)) return ruta + encodeURIComponent(view.slice(prefijo.length));
  }
  return "/";
}

export function pathToView(pathname: string): string {
  const path = pathname.replace(/\/+$/, "") || "/";
  if (POR_RUTA[path]) return POR_RUTA[path];
  for (const [prefijo, ruta] of DINAMICAS) {
    const base = ruta.replace(/\/$/, "");
    if (path.startsWith(base + "/")) {
      const id = decodeURIComponent(path.slice(base.length + 1));
      if (/^\d+$/.test(id)) return prefijo + id;
    }
  }
  return "catalogo";
}

// Pantallas que necesitan sesión: sin sesión se pide iniciarla y luego
// se vuelve a la misma pantalla.
const PRIVADAS = new Set([
  "perfil", "mensajes", "admin", "mis-estadisticas", "billetera", "favoritos", "mis-compras", "mis-ventas",
  "notificaciones", "carrito", "checkout", "publicar-producto", "mis-productos",
]);

export function requiresAuth(view: string): boolean {
  return PRIVADAS.has(view) || view.startsWith("mensajes-producto-") || view.startsWith("editar-producto-");
}

const TITULOS: Record<string, string> = {
  login: "Iniciar sesión",
  registro: "Crear cuenta",
  "recuperar-password": "Recuperar contraseña",
  perfil: "Mi perfil",
  mensajes: "Mensajes",
  admin: "Administración",
  "mis-estadisticas": "Mis estadísticas",
  billetera: "Mi billetera",
  favoritos: "Favoritos",
  "mis-compras": "Mis compras",
  "mis-ventas": "Mis ventas",
  notificaciones: "Notificaciones",
  carrito: "Carrito",
  checkout: "Pago",
  "publicar-producto": "Publicar producto",
  "mis-productos": "Mis productos",
};

export function viewTitle(view: string): string {
  const t = TITULOS[view];
  return t ? `${t} · MGYJ MARKET` : "MGYJ MARKET";
}

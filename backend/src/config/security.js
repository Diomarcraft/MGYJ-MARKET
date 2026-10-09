// Política de Seguridad de Contenido (CSP) para producción: el navegador
// solo ejecuta scripts de este dominio, así un comentario o nombre de
// producto con código malicioso no puede robar la sesión. En desarrollo
// va apagada (Vite usa scripts en línea y recarga en caliente).
//
// Orígenes externos permitidos: Wompi (pago), y Sentry/Plausible solo si
// están configurados (SENTRY_DSN / VITE_SENTRY_DSN, PLAUSIBLE_DOMAIN).

function originOf(url) {
  try { return new URL(url).origin; } catch { return null; }
}

function cspDirectives(env = process.env) {
  const connect = ["'self'", "https://*.wompi.co"];
  const scripts = ["'self'"];
  const sentry = originOf(env.VITE_SENTRY_DSN || env.SENTRY_DSN || "");
  if (sentry) connect.push(sentry);
  if (env.PLAUSIBLE_DOMAIN) {
    const host = (env.PLAUSIBLE_HOST || "https://plausible.io").replace(/\/+$/, "");
    scripts.push(host);
    connect.push(host);
  }
  const directives = {
    defaultSrc: ["'self'"],
    scriptSrc: scripts,
    // Estilos en línea: React y las animaciones los usan en atributos style.
    styleSrc: ["'self'", "'unsafe-inline'"],
    imgSrc: ["'self'", "data:", "blob:", "https:"],
    fontSrc: ["'self'", "data:"],
    connectSrc: connect,
    frameSrc: ["https://checkout.wompi.co"],
    formAction: ["'self'", "https://checkout.wompi.co"],
    frameAncestors: ["'none'"],
    objectSrc: ["'none'"],
    baseUri: ["'self'"],
  };
  if (/^https:/i.test(env.FRONTEND_URL || "")) directives.upgradeInsecureRequests = [];
  return directives;
}

module.exports = { cspDirectives };

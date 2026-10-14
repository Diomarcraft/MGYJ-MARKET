// Revisión al arrancar con NODE_ENV=production: avisa (en la consola)
// de lo que todavía está en modo prueba o es inseguro para recibir
// clientes reales. Con STRICT_PRODUCTION=true, los problemas graves
// detienen el arranque en vez de solo avisar.

function check(env = process.env) {
  const graves = [];
  const avisos = [];
  const https = (u) => /^https:\/\//i.test(u || "");

  if ((env.DB_USER || "root") === "root") graves.push("DB_USER es root. Crea un usuario solo para la app (database/usuario_produccion.sql).");
  if (!env.DB_PASSWORD) graves.push("DB_PASSWORD está vacío.");
  if (!https(env.FRONTEND_URL)) graves.push("FRONTEND_URL debe ser tu dominio con https:// (se usa en correos, Wompi y SEO).");
  if ((env.CORS_ORIGIN || "").split(",").some((o) => o && !https(o.trim()))) avisos.push("CORS_ORIGIN tiene orígenes sin https.");

  if ((env.WOMPI_ENV || "sandbox") !== "production") graves.push("WOMPI_ENV no es production: los pagos son de PRUEBA, no entra dinero real.");
  if ((env.PAYOUT_MODE || "simulated") === "simulated") graves.push("PAYOUT_MODE=simulated: los retiros de los vendedores NO mueven dinero. Usa manual o wompi.");
  if (env.PAYOUT_MODE === "wompi" && (env.WOMPI_PAYOUTS_ENV || "sandbox") !== "production") graves.push("WOMPI_PAYOUTS_ENV no es production.");
  if (!env.WOMPI_EVENTS_SECRET) avisos.push("Falta WOMPI_EVENTS_SECRET: sin él no se pueden verificar los webhooks de Wompi.");

  if (!env.SMTP_HOST) avisos.push("SMTP no configurado: no saldrán correos (recuperar contraseña, compras, envíos).");
  if (env.RATE_LIMIT_DISABLED === "true") graves.push("RATE_LIMIT_DISABLED=true apaga los límites contra fuerza bruta y registros masivos. Es solo para pruebas automáticas.");
  if (env.SHOW_REAL_ERRORS === "true") avisos.push("SHOW_REAL_ERRORS=true muestra detalles internos de errores. Quítalo.");
  if (env.ADMIN_REQUIRE_2FA !== "true") avisos.push("ADMIN_REQUIRE_2FA no está activo: recomendado exigir verificación en dos pasos a los administradores.");
  if (!env.TRUST_PROXY) avisos.push("TRUST_PROXY no definido: si usas Nginx/Caddy/balanceador, pon TRUST_PROXY=1 para que las IPs (límites de intentos) sean las reales.");
  if (!/^[0-9a-fA-F]{64}$/.test(env.PAYOUT_ENCRYPTION_KEY || "")) graves.push("PAYOUT_ENCRYPTION_KEY no es válida (64 caracteres hex).");
  if ((env.JWT_SECRET || "").length < 32) graves.push("JWT_SECRET es muy corto (usa 64+ caracteres aleatorios).");
  if (env.SELLER_VERIFICATION_REQUIRED === "false") graves.push("SELLER_VERIFICATION_REQUIRED=false: los vendedores pueden retirar sin verificar su identidad.");
  if (!env.SENTRY_DSN) avisos.push("SENTRY_DSN no configurado: si algo falla, solo te enterarás por los clientes (ver DEPLOY.md, monitoreo).");

  return { graves, avisos };
}

function run() {
  if (process.env.NODE_ENV !== "production") return;
  const { graves, avisos } = check();
  if (graves.length === 0 && avisos.length === 0) {
    console.log("✅ Revisión de producción: todo en orden.");
    return;
  }
  for (const g of graves) console.error("⛔ PRODUCCIÓN:", g);
  for (const a of avisos) console.warn("⚠️  PRODUCCIÓN:", a);
  if (graves.length && process.env.STRICT_PRODUCTION === "true") {
    console.error("STRICT_PRODUCTION=true: se detiene el arranque hasta corregir lo anterior.");
    process.exit(1);
  }
}

module.exports = { check, run };

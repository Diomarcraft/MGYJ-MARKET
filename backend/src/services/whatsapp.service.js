const pool = require("../config/database");

// ============================================================
// Avisos importantes por WhatsApp (API oficial "WhatsApp Cloud" de Meta).
//
// Apagado hasta configurar en backend/.env:
//   WHATSAPP_TOKEN            token de acceso (Meta → WhatsApp → API Setup)
//   WHATSAPP_PHONE_NUMBER_ID  id del número que envía
//   WHATSAPP_TEMPLATE         nombre de una plantilla APROBADA por Meta con
//                             UNA variable en el cuerpo, p. ej.:
//                             "MGYJ MARKET: {{1}}"
//   WHATSAPP_TEMPLATE_LANG    idioma de la plantilla (por defecto es_CO)
//
// Solo se envía a quien activó los avisos en su perfil (consentimiento) y
// solo para avisos importantes (ventas, preguntas, envíos…), nunca cada
// mensaje del chat. Si WhatsApp falla, la notificación normal no se afecta.
// ============================================================

const IMPORTANTES = [
  "¡Vendiste un producto", "Nueva pregunta", "Te respondieron", "Tu pedido va en camino",
  "Pedido cancelado", "Identidad verificada", "Verificación rechazada", "Reclamo",
  "Reembolso aprobado", "Devolución realizada", "Retiro pagado", "Retiro fallido",
];

const isConfigured = (env = process.env) =>
  !!(env.WHATSAPP_TOKEN && env.WHATSAPP_PHONE_NUMBER_ID && env.WHATSAPP_TEMPLATE);

const esImportante = (titulo) => IMPORTANTES.some((p) => String(titulo || "").startsWith(p));

// Celular colombiano → formato internacional sin "+": 573001234567.
function numeroWhatsapp(raw) {
  let d = String(raw || "").replace(/\D/g, "");
  if (d.length === 12 && d.startsWith("57")) d = d.slice(2);
  return /^3\d{9}$/.test(d) ? `57${d}` : null;
}

// Las variables de plantilla no admiten saltos de línea ni muchos espacios.
function textoPlantilla(titulo, contenido) {
  return `${titulo}. ${contenido}`.replace(/[\r\n\t]+/g, " ").replace(/ {2,}/g, " ").trim().slice(0, 600);
}

async function enviar(numero, texto, env = process.env) {
  const version = env.WHATSAPP_API_VERSION || "v21.0";
  const res = await fetch(`https://graph.facebook.com/${version}/${env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${env.WHATSAPP_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to: numero,
      type: "template",
      template: {
        name: env.WHATSAPP_TEMPLATE,
        language: { code: env.WHATSAPP_TEMPLATE_LANG || "es_CO" },
        components: [{ type: "body", parameters: [{ type: "text", text: texto }] }],
      },
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) {
    const j = await res.json().catch(() => ({}));
    throw new Error(j?.error?.message || `HTTP ${res.status}`);
  }
  return true;
}

// Se llama al crear una notificación. Nunca lanza errores.
async function avisar(userId, titulo, contenido) {
  try {
    if (!isConfigured() || !esImportante(titulo)) return false;
    const [[u]] = await pool.query(
      `SELECT user_phone_number AS phone, user_whatsapp_opt_in AS optin FROM users WHERE user_id = ? AND user_is_active = 1`,
      [userId]
    );
    if (!u || !Number(u.optin)) return false;
    const numero = numeroWhatsapp(u.phone);
    if (!numero) return false;
    await enviar(numero, textoPlantilla(titulo, contenido));
    return true;
  } catch (err) {
    console.error("WhatsApp: no se pudo enviar el aviso:", err.message);
    return false;
  }
}

async function setOptIn(userId, activo) {
  await pool.query(
    `UPDATE users SET user_whatsapp_opt_in = ?, user_whatsapp_opt_in_at = ${activo ? "NOW(6)" : "NULL"} WHERE user_id = ?`,
    [activo ? 1 : 0, userId]
  );
}

module.exports = { isConfigured, esImportante, numeroWhatsapp, textoPlantilla, avisar, setOptIn, enviar, IMPORTANTES };

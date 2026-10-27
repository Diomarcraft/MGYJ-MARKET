// ============================================================
// Correos automáticos de MGYJ MARKET (compra, venta, envío, entrega).
//
// Nunca bloquean ni rompen la operación: si el correo falla (o SMTP no
// está configurado), la compra sigue igual y solo queda un registro en
// la consola. Las notificaciones dentro de la app siguen existiendo.
// ============================================================
const mailer = require("../utils/mailer");

const BRAND = { navy: "#1a2e5a", green: "#2d7a3a" };

const escapeHtml = (text) =>
  String(text ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const cop = (n) => `$${Math.round(Number(n || 0)).toLocaleString("es-CO")} COP`;

function siteUrl() {
  return String(process.env.FRONTEND_URL || process.env.APP_URL || "").trim().replace(/\/+$/, "");
}

/**
 * Plantilla común. `blocks` son párrafos (texto) o { table: [[a, b], …] }.
 */
function layout({ greeting, intro, blocks = [], button, footer }) {
  const htmlBlocks = blocks.map((b) => {
    if (b && b.table) {
      return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 16px;border-collapse:collapse;font-size:14px">
        ${b.table.map(([k, v], i) => `<tr style="background:${i % 2 ? "#ffffff" : "#f6f7fb"}"><td style="padding:8px 10px;color:#5f5f6e">${escapeHtml(k)}</td><td style="padding:8px 10px;text-align:right;font-weight:600;color:#1f2937">${escapeHtml(v)}</td></tr>`).join("")}
      </table>`;
    }
    return `<p style="margin:0 0 14px;font-size:15px;line-height:1.5">${escapeHtml(b)}</p>`;
  }).join("\n");
  const html = `<!doctype html><html><body style="margin:0;background:#f3f4f6;font-family:Arial,Helvetica,sans-serif;color:#1f2937">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 12px"><tr><td align="center">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e5e7eb">
      <tr><td style="background:linear-gradient(90deg,${BRAND.navy},${BRAND.green});background-color:${BRAND.navy};padding:20px 28px;color:#ffffff;font-size:20px;font-weight:bold">MGYJ MARKET</td></tr>
      <tr><td style="padding:28px">
        <p style="margin:0 0 12px;font-size:16px">${escapeHtml(greeting)}</p>
        ${intro ? `<p style="margin:0 0 18px;font-size:15px;line-height:1.5">${escapeHtml(intro)}</p>` : ""}
        ${htmlBlocks}
        ${button ? `<p style="margin:8px 0 22px;text-align:center"><a href="${escapeHtml(button.url)}" style="display:inline-block;background:${BRAND.navy};color:#ffffff;text-decoration:none;padding:14px 28px;border-radius:12px;font-size:15px;font-weight:bold">${escapeHtml(button.label)}</a></p>` : ""}
        <p style="margin:0;font-size:12px;color:#6b7280">${escapeHtml(footer || "Este correo se envió automáticamente desde MGYJ MARKET. No respondas a este mensaje.")}</p>
      </td></tr>
    </table>
  </td></tr></table></body></html>`;
  const text = [
    greeting, "", intro || "",
    ...blocks.map((b) => (b && b.table ? b.table.map(([k, v]) => `${k}: ${v}`).join("\n") : b)),
    button ? `\n${button.label}: ${button.url}` : "",
    "", footer || "Este correo se envió automáticamente desde MGYJ MARKET.",
  ].join("\n");
  return { html, text };
}

async function send(to, subject, content) {
  if (!to) return false;
  if (!mailer.isConfigured()) {
    if (process.env.NODE_ENV !== "production" && process.env.NODE_ENV !== "test") {
      console.log(`[correo] (SMTP sin configurar) para ${to}: ${subject}`);
    }
    return false;
  }
  try {
    await mailer.sendMail({ to, subject, ...content });
    return true;
  } catch (err) {
    console.error(`[correo] No se pudo enviar "${subject}" a ${to}:`, err.message);
    return false;
  }
}

const link = (path) => (siteUrl() ? siteUrl() + path : null);

// ── Comprador: compra confirmada ─────────────────────────────
function purchaseConfirmed({ to, name, orderId, items, subtotal, shipping, total, isCod, discount = 0 }) {
  const url = link("/mis-compras");
  return send(to, `Compra confirmada · Pedido #${orderId}`, layout({
    greeting: `Hola${name ? " " + name : ""}:`,
    intro: isCod
      ? `Recibimos tu pedido #${orderId}. Pagaste el envío en línea; el valor de los productos lo pagas al recibirlos.`
      : `Tu pago fue aprobado. Este es el resumen de tu pedido #${orderId}.`,
    blocks: [
      { table: [
        ...items.map((it) => [`${it.quantity} × ${it.name}`, cop(it.quantity * it.unitPrice)]),
        ["Envío", cop(shipping)],
        ...(discount ? [["Cupón de descuento", "−" + cop(discount)]] : []),
        [isCod ? "Pagas al recibir" : "Total pagado", cop(isCod ? subtotal : total)],
      ] },
      "Te avisaremos cuando el vendedor envíe tu pedido. Si tienes un problema, puedes abrir un reclamo desde \"Mis compras\" antes de confirmar la entrega.",
    ],
    button: url && { label: "Ver mi compra", url },
  }));
}

// ── Vendedor: nueva venta ────────────────────────────────────
function saleNotice({ to, name, orderId, items, buyerName, address, city, isCod }) {
  const url = link("/mis-ventas");
  return send(to, `¡Vendiste! Pedido #${orderId}`, layout({
    greeting: `Hola${name ? " " + name : ""}:`,
    intro: `${buyerName || "Un comprador"} compró en tu tienda. ${isCod ? "Es un pedido contraentrega: cobra el valor de los productos al entregar." : "El pago ya fue aprobado."}`,
    blocks: [
      { table: items.map((it) => [`${it.quantity} × ${it.name}`, cop(it.quantity * it.unitPrice)]) },
      `Envíalo a: ${address}, ${city}.`,
      "Cuando lo envíes, márcalo como \"Enviado\" con la transportadora y el número de guía, así el comprador puede seguirlo.",
    ],
    button: url && { label: "Gestionar mis ventas", url },
  }));
}

// ── Comprador: pedido enviado ────────────────────────────────
function orderShipped({ to, name, orderId, sellerName, carrier, trackingNumber }) {
  const url = link("/mis-compras");
  return send(to, `Tu pedido #${orderId} va en camino`, layout({
    greeting: `Hola${name ? " " + name : ""}:`,
    intro: `${sellerName || "El vendedor"} envió tu pedido #${orderId}.`,
    blocks: [
      { table: [["Transportadora", carrier], ...(trackingNumber ? [["Número de guía", trackingNumber]] : [])] },
      "Cuando lo recibas, confírmalo en \"Mis compras\". Si algo no está bien, abre un reclamo antes de confirmar.",
    ],
    button: url && { label: "Seguir mi pedido", url },
  }));
}

// ── Vendedor: entrega confirmada (dinero disponible) ─────────
function deliveryConfirmed({ to, name, orderId, net, isCod, commission }) {
  const url = link("/billetera");
  return send(to, `Entrega confirmada · Pedido #${orderId}`, layout({
    greeting: `Hola${name ? " " + name : ""}:`,
    intro: isCod
      ? `Se confirmó la entrega del pedido contraentrega #${orderId}. Se descontó la comisión de MGYJ (${cop(commission)}) de tu billetera.`
      : `Se confirmó la entrega del pedido #${orderId}. ${cop(net)} ya están disponibles para retirar.`,
    button: url && { label: "Ir a mi billetera", url },
  }));
}

// ── Recuperación de contraseña ───────────────────────────────
function passwordReset({ to, name, link: resetLink, minutes }) {
  return send(to, "Restablece tu contraseña de MGYJ MARKET", layout({
    greeting: `Hola${name ? " " + name : ""}:`,
    intro: "Recibimos una solicitud para restablecer la contraseña de tu cuenta. Presiona el botón para crear una contraseña nueva.",
    blocks: [`El enlace vence en ${minutes} minutos y sirve una sola vez. Si el botón no funciona, copia esta dirección en tu navegador: ${resetLink}`],
    button: { label: "Restablecer contraseña", url: resetLink },
    footer: "Si no pediste este cambio, ignora este correo: tu contraseña no cambiará.",
  }));
}

// ── Registro: código para confirmar el correo ────────────────
function registerCode({ to, name, code, minutes }) {
  return send(to, `${code} es tu código de MGYJ MARKET`, layout({
    greeting: `Hola${name ? " " + name : ""}:`,
    intro: "Para terminar de crear tu cuenta en MGYJ MARKET, escribe este código en el formulario de registro.",
    blocks: [{ table: [["Tu código", code]] }, `El código vence en ${minutes} minutos.`],
    footer: "Si no estás creando una cuenta en MGYJ MARKET, ignora este correo.",
  }));
}

// ── Vendedor: resultado de la verificación de identidad ──────
function verificationResult({ to, name, approved, note }) {
  const url = link("/billetera");
  return send(to, approved ? "Tu identidad quedó verificada" : "Revisa tu verificación de identidad", layout({
    greeting: `Hola${name ? " " + name : ""}:`,
    intro: approved
      ? "Revisamos tus documentos y tu identidad quedó verificada. Ya puedes retirar el dinero de tus ventas."
      : "Revisamos tus documentos, pero no pudimos aprobar la verificación.",
    blocks: approved ? [] : [{ table: [["Motivo", note || "-"]] }, "Vuelve a enviar los documentos desde tu billetera."],
    button: url && { label: "Ir a mi billetera", url },
  }));
}

// ── Pedido cancelado antes del envío ─────────────────────────
function orderCancelledBuyer({ to, name, orderId, refund }) {
  const url = link("/mis-compras");
  return send(to, `Cancelaste el pedido #${orderId}`, layout({
    greeting: `Hola${name ? " " + name : ""}:`,
    intro: `Tu pedido #${orderId} quedó cancelado y avisamos al vendedor para que no lo envíe.`,
    blocks: refund ? [{ table: [["Te devolvemos", cop(refund)]] }, "La devolución se hace al mismo medio de pago en un plazo de hasta 5 días hábiles. Te avisaremos cuando quede hecha."] : [],
    button: url && { label: "Ver mis compras", url },
  }));
}

function orderCancelledSeller({ to, name, orderId }) {
  const url = link("/mis-ventas");
  return send(to, `Pedido #${orderId} cancelado: no lo envíes`, layout({
    greeting: `Hola${name ? " " + name : ""}:`,
    intro: `El comprador canceló el pedido #${orderId} antes del envío. Las unidades volvieron a tu inventario y la venta se anuló en tu billetera.`,
    button: url && { label: "Ver mis ventas", url },
  }));
}

function refundDone({ to, name, orderId, amount, reference }) {
  return send(to, `Devolución del pedido #${orderId} realizada`, layout({
    greeting: `Hola${name ? " " + name : ""}:`,
    intro: `Ya hicimos la devolución de tu pedido cancelado #${orderId}.`,
    blocks: [{ table: [["Valor", cop(amount)], ["Comprobante", reference]] }, "Según tu banco, puede tardar unos días en verse en tu cuenta."],
  }));
}

module.exports = { layout, purchaseConfirmed, saleNotice, orderShipped, deliveryConfirmed, passwordReset, registerCode, verificationResult, orderCancelledBuyer, orderCancelledSeller, refundDone };

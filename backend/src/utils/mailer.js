const nodemailer = require("nodemailer");

// Envío de correos por SMTP (cualquier proveedor: Gmail con contraseña
// de aplicación, Brevo, Mailgun, SES…). Se configura en backend/.env:
//   SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD (o SMTP_PASS), MAIL_FROM
//   SMTP_SECURE=true fuerza TLS directo (por defecto solo en el puerto 465).
// Si falta SMTP_HOST (o la contraseña de SMTP_USER), isConfigured() es false y nadie intenta enviar.

function isConfigured() {
  // Con usuario pero sin contraseña (instalador sin la clave de aplicación)
  // no se puede enviar: se trata como no configurado, para que el registro
  // no exija un código que nunca llegaría.
  if (!process.env.SMTP_HOST) return false;
  return !process.env.SMTP_USER || !!(process.env.SMTP_PASSWORD || process.env.SMTP_PASS);
}

let transporter = null;
function getTransporter() {
  if (!transporter) {
    const port = Number(process.env.SMTP_PORT) || 587;
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: process.env.SMTP_SECURE ? process.env.SMTP_SECURE === "true" : port === 465,
      auth: process.env.SMTP_USER
        ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD || process.env.SMTP_PASS || "" }
        : undefined,
    });
  }
  return transporter;
}

async function sendMail({ to, subject, text, html }) {
  if (!isConfigured()) throw new Error("SMTP no configurado (SMTP_HOST).");
  await getTransporter().sendMail({
    from: process.env.MAIL_FROM || process.env.SMTP_USER,
    to,
    subject,
    text,
    html,
  });
}

module.exports = { isConfigured, sendMail };

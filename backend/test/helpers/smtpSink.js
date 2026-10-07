// Servidor SMTP mínimo y LOCAL para pruebas: acepta cualquier correo y
// lo guarda en memoria (no envía nada a Internet). Permite comprobar de
// punta a punta que el backend realmente envía el correo de
// recuperación por SMTP y que el enlace funciona.
const net = require("net");

// Quoted-printable → texto UTF-8 (los correos de nodemailer vienen así).
function decodeQuotedPrintable(text) {
  const bytes = text
    .replace(/=\r?\n/g, "")
    .replace(/=([0-9A-F]{2})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
  return Buffer.from(bytes, "latin1").toString("utf8");
}

function startSmtpSink() {
  const messages = [];
  const waiters = [];
  const server = net.createServer((sock) => {
    sock.setEncoding("utf8");
    let buf = "";
    let inData = false;
    let rcpt = [];
    sock.write("220 mgyj-test-sink ESMTP\r\n");
    sock.on("data", (chunk) => {
      buf += chunk;
      for (;;) {
        if (inData) {
          const end = buf.indexOf("\r\n.\r\n");
          if (end < 0) break;
          const raw = buf.slice(0, end).replace(/^\.\./gm, ".");
          buf = buf.slice(end + 5);
          inData = false;
          const msg = { to: rcpt, raw, decoded: decodeQuotedPrintable(raw) };
          rcpt = [];
          messages.push(msg);
          waiters.splice(0).forEach((resolve) => resolve(msg));
          sock.write("250 OK queued\r\n");
          continue;
        }
        const eol = buf.indexOf("\r\n");
        if (eol < 0) break;
        const line = buf.slice(0, eol);
        buf = buf.slice(eol + 2);
        const cmd = line.slice(0, 4).toUpperCase();
        if (cmd === "EHLO") sock.write("250-mgyj-test-sink\r\n250 SIZE 20000000\r\n");
        else if (cmd === "HELO") sock.write("250 mgyj-test-sink\r\n");
        else if (cmd === "RCPT") { rcpt.push(line.replace(/^RCPT TO:\s*/i, "").replace(/[<>]/g, "")); sock.write("250 OK\r\n"); }
        else if (cmd === "DATA") { inData = true; sock.write("354 End data with <CR><LF>.<CR><LF>\r\n"); }
        else if (cmd === "QUIT") { sock.write("221 Bye\r\n"); sock.end(); return; }
        else sock.write("250 OK\r\n"); // MAIL FROM, RSET, NOOP…
      }
    });
    sock.on("error", () => {});
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      resolve({
        port: server.address().port,
        messages,
        // Espera el próximo correo (o devuelve uno ya recibido después de `since`).
        next(since = messages.length, timeoutMs = 5000) {
          if (messages.length > since) return Promise.resolve(messages[since]);
          return new Promise((res, rej) => {
            const t = setTimeout(() => rej(new Error("No llegó ningún correo al SMTP de prueba")), timeoutMs);
            waiters.push((m) => { clearTimeout(t); res(m); });
          });
        },
        close: () => new Promise((r) => server.close(() => r())),
      });
    });
  });
}

module.exports = { startSmtpSink };

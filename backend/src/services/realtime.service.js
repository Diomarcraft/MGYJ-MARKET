const crypto = require("crypto");
const userModel = require("../models/user.model");

// ============================================================
// Tiempo real con Server-Sent Events (SSE): el navegador deja abierta
// una conexión GET y el servidor le empuja avisos ("tienes un mensaje
// nuevo", "nueva notificación"). La app sigue sondeando de vez en
// cuando como respaldo, así que si esta conexión se cae nada se pierde.
//
// EventSource no permite cabeceras, así que el JWT no viaja en la URL:
// primero se pide un "ticket" (POST con el token, válido 60 s y de un
// solo uso) y con él se abre el canal.
//
// Las conexiones viven en la memoria de ESTE proceso. Con un solo
// servidor basta; con varias instancias haría falta Redis (pub/sub).
// ============================================================

const TICKET_TTL_MS = 60 * 1000;
const HEARTBEAT_MS = 25 * 1000;
const MAX_PER_USER = 6;

const tickets = new Map(); // ticket -> { userId, tv, exp }
const clients = new Map(); // userId -> Set<res>

function issueTicket(userId, tokenVersion) {
  const now = Date.now();
  for (const [k, v] of tickets) if (v.exp < now) tickets.delete(k);
  const ticket = crypto.randomBytes(24).toString("hex");
  tickets.set(ticket, { userId: String(userId), tv: Number(tokenVersion || 0), exp: now + TICKET_TTL_MS });
  return ticket;
}

function consumeTicket(ticket) {
  const t = typeof ticket === "string" ? tickets.get(ticket) : null;
  if (!t) return null;
  tickets.delete(ticket);
  return t.exp >= Date.now() ? t : null;
}

function write(res, event, data) {
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

// Abre el canal para la petición GET (ya validado el ticket).
function open(req, res, { userId, tv }) {
  const set = clients.get(userId) || new Set();
  if (set.size >= MAX_PER_USER) {
    const oldest = set.values().next().value; // se cierra la pestaña más vieja
    oldest.end();
    set.delete(oldest);
  }
  res.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no", // Nginx: no acumular la respuesta
  });
  res.write("retry: 5000\n\n");
  write(res, "ready", { ok: true });
  set.add(res);
  clients.set(userId, set);

  // Latido: mantiene viva la conexión a través de proxies y de paso
  // comprueba que la cuenta siga activa y la sesión vigente.
  const beat = setInterval(async () => {
    try {
      const row = await userModel.findById(userId);
      if (!row || !row.is_active || Number(row.token_version || 0) !== tv) {
        write(res, "logout", {});
        return res.end();
      }
      res.write(": ping\n\n");
    } catch {
      res.write(": ping\n\n");
    }
  }, HEARTBEAT_MS);
  beat.unref?.();

  const close = () => {
    clearInterval(beat);
    set.delete(res);
    if (set.size === 0) clients.delete(userId);
  };
  req.on("close", close);
  res.on("close", close);
}

function publish(userId, event, data = {}) {
  const set = clients.get(String(userId));
  if (!set) return 0;
  for (const res of set) {
    try { write(res, event, data); } catch { /* conexión cerrándose */ }
  }
  return set.size;
}

const connectedCount = () => [...clients.values()].reduce((n, s) => n + s.size, 0);

module.exports = { issueTicket, consumeTicket, open, publish, connectedCount };

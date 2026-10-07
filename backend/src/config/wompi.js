const crypto = require("crypto");

// ============================================================
// Wompi — dos productos DISTINTOS, con llaves distintas:
//
// 1) "Recibe pagos" (cobrarle al comprador)
//    API:  https://sandbox.wompi.co/v1  |  https://production.wompi.co/v1
//    Llaves: pub_test_ / prv_test_ / test_integrity_ / test_events_
//    Docs: https://docs.wompi.co/docs/colombia/ambientes-y-llaves/
//
// 2) "Pagos a terceros" / Payouts (desembolsarle al vendedor)
//    API:  https://api.sandbox.payouts.wompi.co/v1 | https://api.payouts.wompi.co/v1
//    Headers: x-api-key, user-principal-id, idempotency-key
//    Es un producto aparte que el comercio debe tener ACTIVADO en su
//    cuenta Wompi; sus llaves salen de Desarrollo > Desarrolladores >
//    Pagos a terceros. Docs: https://docs.wompi.co/en/docs/colombia/introduccion-pagos-a-terceros/
//
// Los datos de tarjeta / Nequi / PSE del comprador se digitan SOLO en
// la página de Wompi: nunca pasan por este backend ni por MySQL.
// ============================================================

const ENV = (process.env.WOMPI_ENV || "sandbox").toLowerCase() === "production" ? "production" : "sandbox";
const API_BASE = ENV === "production" ? "https://production.wompi.co/v1" : "https://sandbox.wompi.co/v1";
const CHECKOUT_URL = "https://checkout.wompi.co/p/";
const WIDGET_SCRIPT_URL = "https://checkout.wompi.co/widget.js";

const PUBLIC_KEY = process.env.WOMPI_PUBLIC_KEY || "";
const PRIVATE_KEY = process.env.WOMPI_PRIVATE_KEY || "";
const INTEGRITY_SECRET = process.env.WOMPI_INTEGRITY_SECRET || "";
const EVENTS_SECRET = process.env.WOMPI_EVENTS_SECRET || "";

// Costo de envío fijo aplicado a todos los pedidos, incluidos los de
// pago contraentrega.
const SHIPPING_FLAT_COP = Number(process.env.SHIPPING_FLAT_COP) || 12000;

function isConfigured() {
  return !!(PUBLIC_KEY && INTEGRITY_SECRET);
}

// Evita el error clásico de mezclar llaves de prueba con producción.
function keysMatchEnvironment() {
  const expected = ENV === "production" ? "_prod_" : "_test_";
  return [PUBLIC_KEY, PRIVATE_KEY].filter(Boolean).every((k) => k.includes(expected));
}

// SHA256(referencia + monto_en_centavos + moneda + secreto_de_integridad)
// https://docs.wompi.co/docs/colombia/widget-checkout-web/
function buildIntegritySignature({ reference, amountInCents, currency = "COP" }) {
  const raw = `${reference}${amountInCents}${currency}${INTEGRITY_SECRET}`;
  return crypto.createHash("sha256").update(raw).digest("hex");
}

function readPath(obj, path) {
  return path.split(".").reduce((acc, key) => (acc == null ? acc : acc[key]), obj);
}

function safeEqualHex(a, b) {
  const x = Buffer.from(String(a || "").toLowerCase());
  const y = Buffer.from(String(b || "").toLowerCase());
  return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y);
}

// Firma de eventos (igual para "Recibe pagos" y para Payouts):
// SHA256(valores de signature.properties concatenados + timestamp + secreto)
// Se compara contra signature.checksum (y contra el header
// X-Event-Checksum si viene). https://docs.wompi.co/docs/colombia/eventos/
function verifyEventChecksum(body, secret = EVENTS_SECRET, headerChecksum = null) {
  if (!secret) return false;
  const properties = body?.signature?.properties;
  const checksum = body?.signature?.checksum;
  const timestamp = body?.timestamp;
  if (!Array.isArray(properties) || !checksum || timestamp === undefined) return false;

  const concatenated = properties.map((path) => readPath(body.data, path)).join("");
  const computed = crypto.createHash("sha256").update(`${concatenated}${timestamp}${secret}`).digest("hex");
  if (!safeEqualHex(computed, checksum)) return false;
  if (headerChecksum && !safeEqualHex(computed, headerChecksum)) return false;
  return true;
}

// Consulta oficial del estado de una transacción por su id.
// GET /v1/transactions/{id} es un endpoint público de Wompi.
async function fetchTransaction(transactionId) {
  const resp = await fetch(`${API_BASE}/transactions/${encodeURIComponent(transactionId)}`);
  if (resp.status === 404) return null;
  if (!resp.ok) throw new Error(`Wompi respondió ${resp.status} al consultar la transacción.`);
  const body = await resp.json();
  return body?.data || null;
}

// Busca transacciones por la referencia de NUESTRA orden. Requiere la
// llave privada (prv_test_ / prv_prod_). Sirve cuando el comprador
// cerró la pestaña y nunca volvió con el ?id= de la transacción.
async function findTransactionsByReference(reference) {
  if (!PRIVATE_KEY) return [];
  const resp = await fetch(`${API_BASE}/transactions?reference=${encodeURIComponent(reference)}`, {
    headers: { Authorization: `Bearer ${PRIVATE_KEY}` },
  });
  if (!resp.ok) throw new Error(`Wompi respondió ${resp.status} al buscar por referencia.`);
  const body = await resp.json();
  return Array.isArray(body?.data) ? body.data : [];
}

module.exports = {
  ENV,
  API_BASE,
  CHECKOUT_URL,
  WIDGET_SCRIPT_URL,
  PUBLIC_KEY,
  SHIPPING_FLAT_COP,
  EVENTS_SECRET,
  isConfigured,
  keysMatchEnvironment,
  buildIntegritySignature,
  verifyEventChecksum,
  fetchTransaction,
  findTransactionsByReference,
};

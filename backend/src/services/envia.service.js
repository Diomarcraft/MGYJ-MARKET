// ============================================================
// Cotización de envíos con Envia.com (varias transportadoras con una
// sola API). Se activa con ENVIA_API_KEY en el .env:
//   ENVIA_API_KEY=…            llave de API (Desarrolladores → Acceso de API)
//   ENVIA_ENV=sandbox|production   (sandbox por defecto)
//   ENVIA_CARRIERS=coordinadora,servientrega,interRapidisimo,tcc,deprisa
// Sin llave, o si Envia no responde, la tienda usa la tarifa fija del
// vendedor (shipping.service), así que comprar nunca se bloquea.
// ============================================================

const TIMEOUT_MS = 8000;
const CACHE_MS = 10 * 60 * 1000;
const DEFAULT_CARRIERS = ["coordinadora", "servientrega", "interRapidisimo", "tcc", "deprisa"];

// Código DANE del departamento → código que usan las transportadoras (ISO 3166-2:CO).
const DEPARTAMENTOS = {
  "05": "ANT", "08": "ATL", "11": "DC", "13": "BOL", "15": "BOY", "17": "CAL", "18": "CAQ", "19": "CAU",
  "20": "CES", "23": "COR", "25": "CUN", "27": "CHO", "41": "HUI", "44": "LAG", "47": "MAG", "50": "MET",
  "52": "NAR", "54": "NSA", "63": "QUI", "66": "RIS", "68": "SAN", "70": "SUC", "73": "TOL", "76": "VAC",
  "81": "ARA", "85": "CAS", "86": "PUT", "88": "SAP", "91": "AMA", "94": "GUA", "95": "GUV", "97": "VAU", "99": "VID",
};

// Nombre que ve el comprador.
const NOMBRES = {
  coordinadora: "Coordinadora", servientrega: "Servientrega", interrapidisimo: "InterRapidísimo", tcc: "TCC",
  deprisa: "Deprisa", fedex: "FedEx", dhl: "DHL", "99minutos": "99 Minutos", noventa9minutos: "99 Minutos",
  mensajerosurbanos: "Mensajeros Urbanos", envia: "Envía",
};

function isConfigured() {
  return !!String(process.env.ENVIA_API_KEY || "").trim();
}

function baseUrl() {
  const env = String(process.env.ENVIA_ENV || "sandbox").trim().toLowerCase();
  return env === "production" || env === "produccion" ? "https://api.envia.com" : "https://api-test.envia.com";
}

function carriers() {
  const list = String(process.env.ENVIA_CARRIERS || "").split(",").map((c) => c.trim()).filter(Boolean);
  return list.length ? list : DEFAULT_CARRIERS;
}

const carrierName = (code) => NOMBRES[String(code || "").toLowerCase()] || String(code || "Transportadora");

// Dirección en el formato de Envia a partir del municipio DANE (5 dígitos).
function address({ name, phone, street, cityCode }) {
  const city = String(cityCode || "");
  const dept = city.slice(0, 2);
  return {
    name: String(name || "MGYJ MARKET").slice(0, 60),
    phone: String(phone || "").replace(/\D/g, "").slice(-10) || "3000000000",
    street: String(street || "Dirección por confirmar").slice(0, 100),
    number: "",
    city: `${city}000`, // Colombia: código DANE de 8 dígitos
    cityCode: city,
    state: DEPARTAMENTOS[dept] || dept,
    stateCode: dept,
    country: "CO",
    postalCode: "",
  };
}

// Paquete: suma los pesos y toma la caja más grande de los productos.
// Productos sin peso/medidas usan un paquete pequeño por defecto.
function buildPackage(items, declaredValue) {
  let weight = 0;
  let length = 0;
  let width = 0;
  let height = 0;
  for (const it of items) {
    const qty = Math.max(1, Number(it.quantity) || 1);
    weight += (Number(it.weightKg) > 0 ? Number(it.weightKg) : 1) * qty;
    length = Math.max(length, Number(it.lengthCm) > 0 ? Number(it.lengthCm) : 20);
    width = Math.max(width, Number(it.widthCm) > 0 ? Number(it.widthCm) : 20);
    height += (Number(it.heightCm) > 0 ? Number(it.heightCm) : 10) * qty;
  }
  return {
    type: "box",
    content: "Productos MGYJ MARKET",
    amount: 1,
    declaredValue: Math.round(declaredValue),
    weight: Math.max(0.1, Math.round(weight * 100) / 100),
    weightUnit: "KG",
    lengthUnit: "CM",
    dimensions: { length: Math.ceil(length), width: Math.ceil(width), height: Math.min(Math.ceil(height), 200) },
  };
}

const cache = new Map();

async function rateOneCarrier(carrier, body, fetchImpl) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetchImpl(`${baseUrl()}/ship/rate/`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${String(process.env.ENVIA_API_KEY).trim()}` },
      body: JSON.stringify({ ...body, shipment: { type: 1, carrier } }),
      signal: ctrl.signal,
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data || !Array.isArray(data.data)) return [];
    return data.data;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Tarifas de todas las transportadoras para un paquete.
 * Devuelve [{ id, carrier, carrierName, service, label, price, days }]
 * ordenadas de la más barata a la más cara ([] si no hay ninguna).
 */
async function rates({ origin, destination, items, declaredValue }, { fetchImpl = globalThis.fetch } = {}) {
  if (!isConfigured() || !origin?.cityCode || !destination?.cityCode) return [];
  const body = {
    origin: address(origin),
    destination: address(destination),
    packages: [buildPackage(items, declaredValue)],
    settings: { currency: "COP" },
  };
  const key = JSON.stringify([baseUrl(), body.origin.cityCode, body.destination.cityCode, body.packages[0], carriers()]);
  const hit = cache.get(key);
  if (hit && hit.until > Date.now()) return hit.value;

  const results = (await Promise.all(carriers().map((c) => rateOneCarrier(c, body, fetchImpl)))).flat();
  const seen = new Set();
  const value = [];
  for (const r of results) {
    const price = Math.round(Number(r.totalPrice));
    if (!r.carrier || !Number.isFinite(price) || price <= 0) continue;
    if (r.currency && String(r.currency).toUpperCase() !== "COP") continue;
    const id = `${r.carrier}:${r.service || "estandar"}`.toLowerCase().slice(0, 120);
    if (seen.has(id)) continue;
    seen.add(id);
    value.push({
      id,
      carrier: String(r.carrier).slice(0, 40),
      carrierName: carrierName(r.carrier),
      service: String(r.service || "estandar").slice(0, 80),
      label: String(r.serviceDescription || r.service || "Estándar").slice(0, 80),
      price,
      days: r.deliveryEstimate ? String(r.deliveryEstimate).slice(0, 40) : null,
    });
  }
  value.sort((a, b) => a.price - b.price);
  if (value.length) cache.set(key, { value, until: Date.now() + CACHE_MS });
  return value;
}

module.exports = { isConfigured, rates, buildPackage, address, carrierName, DEPARTAMENTOS, _cache: cache };

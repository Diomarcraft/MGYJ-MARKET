// Cotización con Envia.com (sin red ni MySQL):  npm test
const test = require("node:test");
const assert = require("node:assert");
const envia = require("../src/services/envia.service");

const ORIGEN = { name: "Tienda Prueba", phone: "320 265 4073", street: "Av 32 #16-26", cityCode: "54001" };
const DESTINO = { name: "Comprador", phone: "3101234567", street: "Calle 10 # 20-30", cityCode: "05001" };

function fakeFetch(porTransportadora, llamadas = []) {
  return async (url, init) => {
    const body = JSON.parse(init.body);
    llamadas.push({ url, auth: init.headers.Authorization, body });
    const data = porTransportadora[body.shipment.carrier];
    if (data === "falla") throw new Error("sin red");
    if (!data) return { ok: false, json: async () => ({ meta: "error", error: { code: 1126 } }) };
    return { ok: true, json: async () => ({ meta: "rate", data }) };
  };
}

test("sin ENVIA_API_KEY no cotiza (rige la tarifa fija)", async () => {
  delete process.env.ENVIA_API_KEY;
  assert.strictEqual(envia.isConfigured(), false);
  assert.deepStrictEqual(await envia.rates({ origin: ORIGEN, destination: DESTINO, items: [], declaredValue: 1000 }, { fetchImpl: () => assert.fail("no debe llamar") }), []);
});

test("arma la dirección colombiana: DANE de 8 dígitos y departamento", () => {
  const a = envia.address(ORIGEN);
  assert.strictEqual(a.city, "54001000");
  assert.strictEqual(a.state, "NSA");
  assert.strictEqual(a.country, "CO");
  assert.strictEqual(a.phone, "3202654073");
  assert.strictEqual(envia.address({ cityCode: "11001" }).state, "DC");
});

test("paquete: suma pesos, usa estándar si no hay medidas", () => {
  const p = envia.buildPackage([
    { quantity: 2, weightKg: 0.5, lengthCm: 30, widthCm: 20, heightCm: 5 },
    { quantity: 1 },
  ], 150000);
  assert.strictEqual(p.weight, 2); // 0,5×2 + 1 (estándar)
  assert.deepStrictEqual(p.dimensions, { length: 30, width: 20, height: 20 }); // 5×2 + 10
  assert.strictEqual(p.declaredValue, 150000);
});

test("cotiza con varias transportadoras, ignora las que fallan y ordena por precio", async () => {
  process.env.ENVIA_API_KEY = "llave-de-prueba";
  process.env.ENVIA_ENV = "sandbox";
  process.env.ENVIA_CARRIERS = "coordinadora,servientrega,tcc,interRapidisimo";
  envia._cache.clear();
  const llamadas = [];
  const fetchImpl = fakeFetch({
    coordinadora: [{ carrier: "coordinadora", service: "ground", serviceDescription: "Terrestre", totalPrice: "18500.4", currency: "COP", deliveryEstimate: "2-3 días" }],
    tcc: [{ carrier: "tcc", service: "mensajeria", serviceDescription: "TCC Mensajeria", totalPrice: 14740, currency: "COP", deliveryEstimate: "1-2 días" },
      { carrier: "tcc", service: "mensajeria", totalPrice: 14740, currency: "COP" }],
    interRapidisimo: "falla",
  }, llamadas);
  const r = await envia.rates({ origin: ORIGEN, destination: DESTINO, items: [{ quantity: 1, weightKg: 1 }], declaredValue: 50000 }, { fetchImpl });
  assert.strictEqual(llamadas.length, 4);
  assert.ok(llamadas.every((l) => l.url === "https://api-test.envia.com/ship/rate/" && l.auth === "Bearer llave-de-prueba"));
  assert.strictEqual(llamadas[0].body.destination.city, "05001000");
  assert.deepStrictEqual(r.map((o) => [o.carrierName, o.price]), [["TCC", 14740], ["Coordinadora", 18500]]);
  assert.strictEqual(r[0].days, "1-2 días");

  // La misma consulta sale de la memoria (10 min) sin volver a llamar.
  await envia.rates({ origin: ORIGEN, destination: DESTINO, items: [{ quantity: 1, weightKg: 1 }], declaredValue: 50000 }, { fetchImpl });
  assert.strictEqual(llamadas.length, 4);
});

test("producción usa la API real", async () => {
  process.env.ENVIA_ENV = "production";
  process.env.ENVIA_CARRIERS = "tcc";
  envia._cache.clear();
  const llamadas = [];
  await envia.rates({ origin: ORIGEN, destination: DESTINO, items: [], declaredValue: 1 }, { fetchImpl: fakeFetch({}, llamadas) });
  assert.strictEqual(llamadas[0].url, "https://api.envia.com/ship/rate/");
  delete process.env.ENVIA_API_KEY; delete process.env.ENVIA_ENV; delete process.env.ENVIA_CARRIERS;
});

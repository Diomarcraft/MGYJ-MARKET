const test = require("node:test");
const assert = require("node:assert");
const w = require("../src/services/whatsapp.service");

test("WhatsApp: números, avisos importantes y texto de plantilla", () => {
  assert.strictEqual(w.numeroWhatsapp("300 123 4567"), "573001234567");
  assert.strictEqual(w.numeroWhatsapp("+57 310-555-0000"), "573105550000");
  assert.strictEqual(w.numeroWhatsapp("601 555 1234"), null, "un fijo no recibe WhatsApp");
  assert.strictEqual(w.esImportante("¡Vendiste un producto! (contraentrega)"), true);
  assert.strictEqual(w.esImportante("Nuevo mensaje"), false, "los mensajes del chat no van por WhatsApp");
  assert.strictEqual(w.textoPlantilla("Nueva pregunta", "Hola\n\n¿tiene    talla M?"), "Nueva pregunta. Hola ¿tiene talla M?");
  assert.strictEqual(w.isConfigured({}), false);
  assert.strictEqual(w.isConfigured({ WHATSAPP_TOKEN: "t", WHATSAPP_PHONE_NUMBER_ID: "1", WHATSAPP_TEMPLATE: "aviso" }), true);
});

test("WhatsApp: el envío usa la plantilla aprobada (API simulada)", async () => {
  const original = global.fetch;
  let pedido = null;
  global.fetch = async (url, opts) => { pedido = { url, opts }; return { ok: true, json: async () => ({}) }; };
  try {
    const env = { WHATSAPP_TOKEN: "tok", WHATSAPP_PHONE_NUMBER_ID: "999", WHATSAPP_TEMPLATE: "aviso_mgyj" };
    await w.enviar("573001234567", "Nueva pregunta. ¿Tiene garantía?", env);
    assert.match(pedido.url, /graph\.facebook\.com\/v\d+\.\d+\/999\/messages$/);
    assert.strictEqual(pedido.opts.headers.Authorization, "Bearer tok");
    const body = JSON.parse(pedido.opts.body);
    assert.strictEqual(body.to, "573001234567");
    assert.strictEqual(body.template.name, "aviso_mgyj");
    assert.strictEqual(body.template.language.code, "es_CO");
    assert.strictEqual(body.template.components[0].parameters[0].text, "Nueva pregunta. ¿Tiene garantía?");
  } finally {
    global.fetch = original;
  }
});

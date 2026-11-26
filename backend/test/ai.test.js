// IA para publicaciones (sin red, sin gastar):  npm test
const test = require("node:test");
const assert = require("node:assert");
const ai = require("../src/services/ai.service");

// PNG de 1x1 píxel.
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

function fakeClient(result, calls = []) {
  return {
    beta: {
      messages: {
        parse: async (params) => {
          calls.push(params);
          if (result instanceof Error) throw result;
          return result;
        },
      },
    },
  };
}

const OK = {
  stop_reason: "end_turn",
  parsed_output: {
    nombre: "Audífonos inalámbricos Sony WH-1000XM4 con cancelación de ruido",
    descripcion: "Audífonos en buen estado.",
    categoria: "electronica",
    especificaciones: [
      { label: "Marca", value: "Sony" },
      { label: "", value: "vacío" },
      ...Array.from({ length: 12 }, (_, i) => ({ label: `Dato ${i}`, value: "x" })),
    ],
  },
};

test.beforeEach(() => ai._usage.clear());

test("sin ANTHROPIC_API_KEY la IA está apagada", async () => {
  delete process.env.ANTHROPIC_API_KEY;
  assert.strictEqual(ai.isEnabled(), false);
  await assert.rejects(ai.suggestListing("1", { name: "Algo" }), (e) => e.status === 503 && e.code === "AI_DISABLED");
});

test("arma la petición con fotos y datos del vendedor, y limpia la respuesta", async () => {
  const calls = [];
  const s = await ai.suggestListing("1", { name: "audifonos sony", notes: "usados 3 meses", images: [PNG, "basura"] }, { client: fakeClient(OK, calls) });
  const p = calls[0];
  assert.strictEqual(p.output_config.effort, "low");
  assert.strictEqual(p.fallbacks, "default");
  const content = p.messages[0].content;
  assert.strictEqual(content.filter((b) => b.type === "image").length, 1); // "basura" se descarta
  assert.strictEqual(content[0].source.media_type, "image/png");
  assert.match(content.at(-1).text, /usados 3 meses/);
  assert.strictEqual(s.category, "electronica");
  assert.strictEqual(s.specifications.length, 10); // máximo 10, sin filas vacías
  assert.deepStrictEqual(s.specifications[0], { label: "Marca", value: "Sony" });
});

test("sin fotos ni texto no llama a la IA", async () => {
  await assert.rejects(
    ai.suggestListing("1", {}, { client: fakeClient(OK, [], () => assert.fail("no debe llamar")) }),
    (e) => e.status === 400
  );
});

test("si la IA se niega, avisa y no descuenta el uso", async () => {
  await assert.rejects(
    ai.suggestListing("2", { name: "x" }, { client: fakeClient({ stop_reason: "refusal", parsed_output: null }) }),
    (e) => e.code === "AI_NO_RESULT"
  );
  assert.strictEqual(ai._usage.get("2").count, 0);
});

test("límite diario por usuario", async () => {
  process.env.AI_DAILY_LIMIT_PER_USER = "2";
  const client = fakeClient(OK);
  await ai.suggestListing("3", { name: "x" }, { client });
  await ai.suggestListing("3", { name: "x" }, { client });
  await assert.rejects(ai.suggestListing("3", { name: "x" }, { client }), (e) => e.status === 429 && e.code === "AI_LIMIT");
  await ai.suggestListing("4", { name: "x" }, { client }); // otro usuario sí puede
  delete process.env.AI_DAILY_LIMIT_PER_USER;
});

test("un error de la API se traduce a un mensaje amable y devuelve el uso", async () => {
  await assert.rejects(
    ai.suggestListing("5", { name: "x" }, { client: fakeClient(new Error("sin red")) }),
    (e) => e.status === 503 && e.expose === true
  );
  assert.strictEqual(ai._usage.get("5").count, 0);
});

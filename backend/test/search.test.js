// Buscador tolerante (sin MySQL):  npm test
const test = require("node:test");
const assert = require("node:assert");
const { buildDoc, prepareQuery, scoreDoc, normalize } = require("../src/utils/textSearch");

const P = (name, extra = {}) => ({ name, description: "", categoryName: "Electrónica", categorySlug: "electronica", categoryCode: "ELEC", specs: [], seller: "Tienda Prueba", ...extra });

const CATALOG = [
  P("Teléfono Samsung Galaxy A54", { specs: [{ label: "Marca", value: "Samsung" }] }),
  P("Celular Galaxy Negro Samsung", { specs: [{ label: "Color", value: "Negro" }] }),
  P("Celular Samsung Galaxy S23"),
  P("iPhone 15"),
  P("iPhone 15 Pro"),
  P("iPhone 15 Pro Max"),
  P("iPhone 14"),
  P("Funda transparente", { description: "Compatible con iPhone 15 y iPhone 15 Pro" }),
  P("Computador portátil Lenovo IdeaPad", { specs: [{ label: "Marca", value: "Lenovo" }, { label: "RAM", value: "16 GB" }] }),
  P("Audífonos Sony inalámbricos WH-1000XM5"),
  P("Cámara Canon EOS Rebel"),
  P("Televisor LG 55 pulgadas 4K"),
  P("Camisa deportiva Nike Hombre", { categoryName: "Ropa", categorySlug: "ropa", categoryCode: "ROPA" }),
  P("adidas Balón de Fútbol World Cup", { categoryName: "Deportes", categorySlug: "deportes", categoryCode: "DEPO" }),
  P("Cállese y Venda! Técnicas para cerrar la venta", { categoryName: "Libros", categorySlug: "libros", categoryCode: "LIBR" }),
].map((p, i) => ({ id: i + 1, name: p.name, doc: buildDoc(p) }));

// Igual que el servicio: filtra y ordena por (palabras que coinciden, puntaje).
function search(query) {
  const prepared = prepareQuery(query);
  return CATALOG
    .map((p) => ({ p, s: scoreDoc(p.doc, prepared) }))
    .filter((r) => r.s)
    .sort((a, b) => b.s.matched - a.s.matched || b.s.score - a.s.score)
    .map((r) => r.p.name);
}

const SAMSUNG = ["Teléfono Samsung Galaxy A54", "Celular Galaxy Negro Samsung", "Celular Samsung Galaxy S23"];

test("normalización: tildes, mayúsculas, signos y espacios no importan", () => {
  for (const q of ["Teléfono Samsung", "telefono samsung", "TELÉFONO SAMSUNG", "teléfono   samsung"]) {
    assert.strictEqual(normalize(q), "telefono samsung");
  }
  // El nombre original no se toca: solo se usa para comparar.
  assert.strictEqual(CATALOG[0].name, "Teléfono Samsung Galaxy A54");
});

test("tildes: telefono = teléfono, camara = cámara, audifonos = audífonos, computacion", () => {
  assert.deepStrictEqual(search("telefono"), search("teléfono"));
  assert.strictEqual(search("telefono")[0], "Teléfono Samsung Galaxy A54");
  assert.deepStrictEqual(search("camara"), search("cámara"));
  assert.strictEqual(search("camara")[0], "Cámara Canon EOS Rebel");
  assert.deepStrictEqual(search("audifonos"), search("audífonos"));
  assert.strictEqual(search("audifonos")[0], "Audífonos Sony inalámbricos WH-1000XM5");
});

test("mayúsculas: SAMSUNG = Samsung = samsung = SaMsUnG", () => {
  const base = search("samsung");
  for (const q of ["SAMSUNG", "Samsung", "SaMsUnG"]) assert.deepStrictEqual(search(q), base);
  assert.deepStrictEqual([...base].sort(), [...SAMSUNG].sort());
});

test("errores de escritura: samsng, samsumg, samsun encuentran Samsung", () => {
  for (const q of ["samsng", "samsumg", "samsun"]) {
    const r = search(q);
    for (const name of SAMSUNG) assert.ok(r.includes(name), `${q} → ${name}`);
  }
});

test("errores de escritura: computdor, computad, computr encuentran computador", () => {
  for (const q of ["computador", "computdor", "computad", "computr"]) {
    assert.strictEqual(search(q)[0], "Computador portátil Lenovo IdeaPad", q);
  }
});

test("errores de escritura: telefo, telefono, telofono encuentran teléfono", () => {
  for (const q of ["telefo", "telefono", "telofono"]) {
    assert.strictEqual(search(q)[0], "Teléfono Samsung Galaxy A54", q);
  }
});

test("búsqueda parcial: telefo, comput, sams, iphone, audifo", () => {
  assert.ok(search("telefo").includes("Teléfono Samsung Galaxy A54"));
  assert.ok(search("comput").includes("Computador portátil Lenovo IdeaPad"));
  for (const name of SAMSUNG) assert.ok(search("sams").includes(name));
  assert.ok(search("iphone").includes("iPhone 15 Pro Max"));
  assert.ok(search("audifo").includes("Audífonos Sony inalámbricos WH-1000XM5"));
});

test("varias palabras en cualquier orden", () => {
  assert.strictEqual(search("celular samsung negro")[0], "Celular Galaxy Negro Samsung");
  const a = search("celular samsung");
  const b = search("samsung celular");
  // Mismos resultados; el orden puede premiar la frase escrita tal cual.
  assert.deepStrictEqual([...a].sort(), [...b].sort());
  assert.ok(a.includes("Celular Samsung Galaxy S23") && a.includes("Celular Galaxy Negro Samsung"));
});

test("relacionada y ranking: iphone 15 → 15, 15 Pro, 15 Pro Max primero; no el 14", () => {
  const r = search("iphone 15");
  assert.deepStrictEqual(r.slice(0, 3), ["iPhone 15", "iPhone 15 Pro", "iPhone 15 Pro Max"]);
  assert.ok(!r.includes("iPhone 14"));
  // La funda solo lo menciona en la descripción: aparece, pero después.
  assert.ok(r.indexOf("Funda transparente") > 2);
  assert.deepStrictEqual(search("iphone 15 pro").slice(0, 2), ["iPhone 15 Pro", "iPhone 15 Pro Max"]);
  const pro = search("iphone pro");
  assert.ok(pro.includes("iPhone 15 Pro") && pro.includes("iPhone 15 Pro Max"));
  assert.ok(!pro.includes("iPhone 14"));
});

test("sinónimos: celular encuentra teléfonos y viceversa", () => {
  assert.ok(search("celular").includes("Teléfono Samsung Galaxy A54"));
  assert.ok(search("telefono").includes("Celular Samsung Galaxy S23"));
  assert.ok(search("portatil").includes("Computador portátil Lenovo IdeaPad"));
});

test("sin resultados absurdos", () => {
  assert.deepStrictEqual(search("televisor"), ["Televisor LG 55 pulgadas 4K"]);
  assert.deepStrictEqual(search("xyzqwerty"), []);
  assert.deepStrictEqual(search("helicoptero"), []);
  assert.ok(!search("telefono").includes("Televisor LG 55 pulgadas 4K"));
  assert.ok(!search("camara").includes("Camisa deportiva Nike Hombre"));
});

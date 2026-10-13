const test = require("node:test");
const assert = require("node:assert");
const { toCsv, celda } = require("../src/services/export.service");

test("CSV para Excel: tildes, separador ; y celdas seguras", () => {
  assert.strictEqual(celda("Camiseta; talla M"), '"Camiseta; talla M"');
  assert.strictEqual(celda('Dice "hola"'), '"Dice ""hola"""');
  assert.strictEqual(celda('a;"b"'), '"a;""b"""');
  assert.strictEqual(celda("=HYPERLINK(\"x\")").startsWith("\"'=") || celda("=HYPERLINK(\"x\")").startsWith("'="), true, "no se ejecuta como fórmula");
  assert.strictEqual(celda("-5"), "'-5");
  assert.strictEqual(celda(15000), "15000");
  const csv = toCsv([{ titulo: "Producto", valor: (r) => r.n }, { titulo: "Valor", valor: (r) => r.v }], [{ n: "Pañuelo", v: 12000 }]);
  assert.ok(csv.startsWith("\uFEFF"), "BOM para que Excel lea UTF-8");
  assert.strictEqual(csv.slice(1), "Producto;Valor\r\nPañuelo;12000\r\n");
});

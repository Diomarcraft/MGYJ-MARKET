// Pruebas del lote 7 (no necesitan MySQL):  npm test
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const os = require("os");

// Las pruebas escriben en una carpeta temporal, no en backend/uploads.
process.env.UPLOADS_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "mgyj-uploads-"));

const imageStore = require("../src/utils/imageStore");
const stock = require("../src/services/stock.service");

// PNG 1×1 real
const PNG_1PX =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

test("imágenes: el base64 se guarda como archivo y en la base queda solo la ruta", () => {
  const [stored] = imageStore.storeImages([PNG_1PX]);
  assert.match(stored, /^\/uploads\/products\/[a-f0-9]{32}\.png$/);
  const file = path.join(imageStore.PRODUCTS_DIR, path.basename(stored));
  assert.ok(fs.existsSync(file));

  // Al editar se conserva la ruta existente y se ignora la imagen de relleno.
  const again = imageStore.storeImages([stored, "https://images.unsplash.com/x.jpg"]);
  assert.deepStrictEqual(again, [stored]);

  imageStore.deleteUnused([stored], []);
  setTimeout(() => assert.ok(!fs.existsSync(file)), 50);
});

test("imágenes: rechaza archivos que no son imágenes aunque digan serlo", () => {
  const fake = "data:image/png;base64," + Buffer.from("<script>alert(1)</script>").toString("base64");
  assert.throws(() => imageStore.storeImages([fake]), /Solo se permiten imágenes/);
  assert.throws(() => imageStore.storeImages(Array(6).fill(PNG_1PX)), /Máximo 5/);
});

test("imágenes: no acepta rutas inventadas (path traversal)", () => {
  assert.ok(!imageStore.isStoredPath("/uploads/products/../../.env"));
  assert.ok(!imageStore.isStoredPath("/uploads/products/abc.jpg"));
  assert.deepStrictEqual(imageStore.storeImages(["/uploads/products/../../.env"]), []);
});

test("stock: cantidad al publicar (mín. 1) y al editar (mín. 0)", () => {
  assert.strictEqual(stock.parseStock("3"), 3);
  assert.strictEqual(stock.parseStock(1), 1);
  assert.throws(() => stock.parseStock(0), /entre 1 y 9999/);
  assert.strictEqual(stock.parseStock(0, { min: 0 }), 0);
  assert.throws(() => stock.parseStock(1.5), /entero/);
  assert.throws(() => stock.parseStock(""), /entero/);
  assert.throws(() => stock.parseStock(10000), /9999/);
});

// Conexión falsa: simula el UPDATE condicional de la reserva.
function fakeStockConn(products) {
  return {
    async query(sql, params) {
      if (sql.includes("UPDATE products SET prod_stock = prod_stock - ?")) {
        const [qty, id] = params;
        const p = products[id];
        if (!p || p.stock < qty) return [{ affectedRows: 0 }];
        p.stock -= qty;
        return [{ affectedRows: 1 }];
      }
      if (sql.includes("SELECT prod_name, prod_stock FROM products")) {
        const p = products[params[0]];
        return [[{ prod_name: p.name, prod_stock: p.stock }]];
      }
      throw new Error("consulta no esperada: " + sql);
    },
  };
}

test("stock: la reserva no deja vender más unidades de las que hay", async () => {
  const products = { 1: { name: "iPhone 15 Pro Max", stock: 2 } };
  const conn = fakeStockConn(products);
  await stock.reserveItems(conn, [{ id: 1, quantity: 2 }]);
  assert.strictEqual(products[1].stock, 0);
  await assert.rejects(stock.reserveItems(conn, [{ id: 1, quantity: 1 }]), /agotado/);
  products[1].stock = 1;
  await assert.rejects(stock.reserveItems(conn, [{ id: 1, quantity: 3 }]), /Solo quedan 1/);
});

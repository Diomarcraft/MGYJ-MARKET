// Pasa las imágenes de productos guardadas en base64 dentro de MySQL a
// archivos en backend/uploads/products/. En la base queda solo la ruta.
// Seguro de ejecutar varias veces (solo toca las que siguen en base64).
//   npm run images:migrate
require("dotenv").config();
const pool = require("../src/config/database");
const { parseImages } = require("../src/models/product.model");
const imageStore = require("../src/utils/imageStore");

(async () => {
  // Solo ids primero: las filas con base64 pesan mucho.
  const [ids] = await pool.query(`SELECT prod_id FROM products WHERE prod_images LIKE '%data:image%' ORDER BY prod_id`);
  let migrated = 0;
  for (const { prod_id } of ids) {
    const [[row]] = await pool.query(`SELECT prod_images FROM products WHERE prod_id = ?`, [prod_id]);
    const before = parseImages(row.prod_images);
    let after;
    try {
      after = imageStore.storeImages(before);
    } catch (err) {
      console.error(`❌ Producto ${prod_id}: ${err.message} (se deja como estaba)`);
      continue;
    }
    if (after.length === 0) continue;
    await pool.query(`UPDATE products SET prod_images = ? WHERE prod_id = ?`, [JSON.stringify(after), prod_id]);
    migrated += 1;
    console.log(`✅ Producto ${prod_id}: ${after.length} imagen(es) → archivos`);
  }
  console.log(`Listo: ${migrated} de ${ids.length} producto(s) migrados.`);
  await pool.end();
})().catch((err) => { console.error(err); process.exit(1); });

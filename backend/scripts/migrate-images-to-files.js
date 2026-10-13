// Pasa las imágenes (productos, fotos de perfil y fotos del chat) guardadas en base64 dentro de MySQL a
// archivos en backend/uploads/ (products, avatars, chat). En la base queda solo la ruta.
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

  // Fotos de perfil antiguas en base64 → uploads/avatars/
  const [users] = await pool.query(`SELECT user_id FROM users WHERE user_avatar_url LIKE 'data:image%'`);
  let avatars = 0;
  for (const { user_id } of users) {
    const [[row]] = await pool.query(`SELECT user_avatar_url FROM users WHERE user_id = ?`, [user_id]);
    try {
      const ruta = imageStore.storeSingle(row.user_avatar_url, "avatars");
      await pool.query(`UPDATE users SET user_avatar_url = ? WHERE user_id = ? AND user_avatar_url LIKE 'data:image%'`, [ruta, user_id]);
      avatars += 1;
    } catch (err) {
      console.error(`❌ Foto de perfil del usuario ${user_id}: ${err.message} (se deja como estaba)`);
    }
  }
  console.log(`Listo: ${avatars} de ${users.length} foto(s) de perfil migradas.`);

  // Fotos enviadas por el chat en base64 → uploads/chat/
  const [msgs] = await pool.query(`SELECT mess_id FROM messages WHERE mess_content LIKE 'data:image%'`);
  let chat = 0;
  for (const { mess_id } of msgs) {
    const [[row]] = await pool.query(`SELECT mess_content FROM messages WHERE mess_id = ?`, [mess_id]);
    try {
      const ruta = imageStore.storeSingle(row.mess_content, "chat");
      await pool.query(`UPDATE messages SET mess_content = ? WHERE mess_id = ? AND mess_content LIKE 'data:image%'`, [ruta, mess_id]);
      chat += 1;
    } catch (err) {
      console.error(`❌ Foto del mensaje ${mess_id}: ${err.message} (se deja como estaba)`);
    }
  }
  console.log(`Listo: ${chat} de ${msgs.length} foto(s) del chat migradas.`);
  await pool.end();
})().catch((err) => { console.error(err); process.exit(1); });

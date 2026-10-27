const crypto = require("crypto");
const pool = require("../config/database");
const { categoryCodeToSlug } = require("../utils/categories");
const { parseStoredSpecifications } = require("../utils/specifications");
const { isStoredPath } = require("../utils/imageStore");
const ratingModel = require("./rating.model");

// Imagen propia de relleno (figma_frontend/public): no se usan imágenes de
// terceros sin licencia ni se envían visitas a servidores externos.
const PLACEHOLDER_IMG = "/placeholder-producto.svg";

// Lee prod_images tal como está guardado en la base y siempre
// devuelve un array de imágenes válidas (strings "data:image/...").
// Centralizado aquí porque el dato puede venir en varias formas según
// cuándo se guardó el producto (array JSON normal, un string suelto,
// o incluso JSON corrupto con el base64 crudo adentro) — cualquier
// otro lugar que necesite leer imágenes (el carrito, por ejemplo)
// debe usar esta misma función en vez de reinventar el parseo.
function parseImages(raw) {
  let images = [];
  try {
    if (raw) {
      const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
      if (Array.isArray(parsed)) {
        images = parsed;
      } else if (typeof parsed === "string" && parsed.trim() !== "") {
        images = [parsed];
      }
    }
  } catch (e) {
    if (typeof raw === "string" && raw.includes("data:image")) {
      images = [raw.replace(/[\[\]"]/g, "").trim()];
    } else {
      images = [];
    }
  }
  // Imágenes nuevas: ruta a archivo (/uploads/products/…). Imágenes de
  // antes de la migración: base64 ("data:image/…"), siguen funcionando.
  return images.filter((img) => typeof img === "string" && (img.startsWith("data:image") || isStoredPath(img)));
}

function firstImage(raw) {
  const images = parseImages(raw);
  return images[0] || "";
}

const LIST_SELECT = `
  SELECT
    p.prod_id            AS id,
    p.prod_name           AS name,
    p.prod_description    AS description,
    p.prod_price           AS price,
    p.prod_stock           AS stock,
    p.prod_images           AS images_json,
    p.prod_specifications    AS specs_json,
    p.prod_location           AS location,
    p.prod_views               AS views,
    p.prod_is_active            AS is_active,
    p.prod_deleted_at            AS deleted_at,
    p.prod_created_at             AS created_at,
    p.prod_variant_label1          AS variant_label1,
    p.prod_weight_kg      AS weight_kg,
    p.prod_length_cm      AS length_cm,
    p.prod_width_cm       AS width_cm,
    p.prod_height_cm      AS height_cm,
    u.user_id             AS seller_id,
    u.user_first_name      AS seller_first_name,
    u.user_last_name        AS seller_last_name,
    u.user_email              AS seller_email,
    u.user_avatar_url          AS seller_avatar,
    u.user_is_company           AS seller_is_company,
    u.user_company_name          AS seller_company_name,
    c.cate_code           AS category_code,
    c.cate_name            AS category_name
  FROM products p
  JOIN users u ON u.user_id = p.prod_seller_id
  JOIN categories c ON c.cate_id = p.prod_cate_id
`;

function computeEstado(row) {
  if (row.deleted_at) return "eliminado";
  if (!row.is_active) return "pausado";
  return "activo";
}

function rowToProducto(row, comments, sellerRating) {
  const images = parseImages(row.images_json);

  // prod_specifications es una columna JSON nativa de MySQL: mysql2 a
  // veces la entrega ya convertida en array y otras como texto. El
  // parseo vive en utils/specifications.js y devuelve TODAS las
  // especificaciones guardadas (hasta 10), sin recortar ni inventar.
  const specs = parseStoredSpecifications(row.specs_json);

  const sellerFullName = `${row.seller_first_name ?? ""} ${row.seller_last_name ?? ""}`.trim();
  const isCompany = !!row.seller_is_company;
  const companyName = row.seller_company_name || "";

  // Nombre público de quien reseña: "Juan P." (sin correo ni apellido completo).
  const reviews = (comments || []).map((c) => ({
    id: String(c.id),
    userId: c.user_id != null ? String(c.user_id) : "",
    userEmail: "",
    userName: `${c.first_name || "Usuario"}${c.last_name ? ` ${String(c.last_name).charAt(0)}.` : ""}`,
    rating: c.rating || 5,
    comment: c.content,
    date: new Date(c.created_at).toLocaleDateString("es-CO"),
  }));

  // Si no quedó ninguna imagen válida, usamos el placeholder genérico.
  const primeraImg = images[0] || PLACEHOLDER_IMG;

  return {
    id: row.id,
    name: row.name,
    price: parseFloat(row.price || 0),
    stock: Number(row.stock || 0), // unidades disponibles (0 = agotado)
    // Tiene talla/color…: para comprar hay que elegir en el detalle.
    hasVariants: !!row.variant_label1,
    category: categoryCodeToSlug(row.category_code),
    image: primeraImg, // Forzamos la miniatura limpia para el catálogo
    seller: sellerFullName,
    // El correo del vendedor NO se publica: el frontend usa su id.
    sellerId: String(row.seller_id),
    description: row.description || "",
    images: images.length ? images : [PLACEHOLDER_IMG], // Pasamos el array completo al frontend
    specifications: specs,
    location: row.location || "Colombia",
    // Peso y medidas del paquete (para cotizar el envío); null si no los puso.
    paquete: row.weight_kg != null
      ? { weightKg: Number(row.weight_kg), lengthCm: Number(row.length_cm), widthCm: Number(row.width_cm), heightCm: Number(row.height_cm) }
      : null,
    views: row.views || 0,
    published: new Date(row.created_at).toLocaleDateString("es-CO", { year: "numeric", month: "long", day: "numeric" }),
    estado: computeEstado(row),
    sellerInfo: {
      name: isCompany && companyName ? companyName : sellerFullName,
      avatar: row.seller_avatar || "",
      isCompany,
      companyName,
      // Calificación que le dan los compradores al vendedor (por pedidos).
      rating: sellerRating || { average: 0, count: 0 },
    },
    reviews,
  };
}


async function commentsByProductIds(ids) {
  if (ids.length === 0) return {};
  const [rows] = await pool.query(
    `SELECT c.comm_id AS id, c.comm_prod_id AS product_id, c.comm_content AS content, c.comm_rating AS rating,
            c.comm_created_at AS created_at, c.comm_user_id AS user_id,
            u.user_first_name AS first_name, u.user_last_name AS last_name
     FROM comments c LEFT JOIN users u ON u.user_id = c.comm_user_id
     WHERE c.comm_prod_id IN (?) AND c.comm_is_active = 1 ORDER BY c.comm_created_at DESC`,
    [ids]
  );
  const map = {};
  for (const r of rows) {
    if (!map[r.product_id]) map[r.product_id] = [];
    map[r.product_id].push(r);
  }
  return map;
}

// IMPORTANTE: las imágenes se guardan en base64 dentro de prod_images
// y pueden pesar varios MB. Si se hace "ORDER BY" en la misma
// consulta que trae esa columna, MySQL intenta ordenar filas enormes
// en su sort buffer y falla con "Out of sort memory". Por eso el
// orden se calcula aparte, con una consulta liviana (solo el id),
// y las filas completas se piden después sin ORDER BY.
async function orderedIds(whereSql, params = []) {
  const [rows] = await pool.query(
    `SELECT prod_id AS id FROM products p WHERE ${whereSql} ORDER BY p.prod_created_at DESC`,
    params
  );
  return rows.map((r) => r.id);
}

async function rowsByIds(ids) {
  if (ids.length === 0) return [];
  const [rows] = await pool.query(`${LIST_SELECT} WHERE p.prod_id IN (?)`, [ids]);
  const byId = {};
  rows.forEach((r) => { byId[r.id] = r; });
  return ids.map((id) => byId[id]).filter(Boolean);
}

// Productos completos (con reseñas y calificación del vendedor) en el
// MISMO orden de `ids`. Lo usa el buscador para armar la página pedida.
async function findManyByIds(ids) {
  if (!ids.length) return [];
  const rows = await rowsByIds(ids);
  const commentMap = await commentsByProductIds(ids);
  const ratings = await ratingModel.averagesForSellers([...new Set(rows.map((r) => r.seller_id))]);
  return rows.map((r) => rowToProducto(r, commentMap[r.id], ratings[r.seller_id]));
}

// Productos de un vendedor (activos y pausados; nunca los eliminados).
async function listBySeller(sellerId, limit = 200) {
  const [idRows] = await pool.query(
    `SELECT prod_id AS id FROM products WHERE prod_seller_id = ? AND prod_deleted_at IS NULL
     ORDER BY prod_created_at DESC, prod_id DESC LIMIT ?`,
    [sellerId, limit]
  );
  return findManyByIds(idRows.map((r) => r.id));
}

async function listAll() {
  const ids = await orderedIds("p.prod_deleted_at IS NULL");
  const rows = await rowsByIds(ids);
  const commentMap = await commentsByProductIds(ids);
  const ratings = await ratingModel.averagesForSellers([...new Set(rows.map((r) => r.seller_id))]);
  return rows.map((r) => rowToProducto(r, commentMap[r.id], ratings[r.seller_id]));
}

async function findById(id) {
  const [rows] = await pool.query(`${LIST_SELECT} WHERE p.prod_id = ?`, [id]);
  if (rows.length === 0) return null;
  const commentMap = await commentsByProductIds([id]);
  const ratings = await ratingModel.averagesForSellers([rows[0].seller_id]);
  const variants = (await require("../services/variants.service").forProducts([id]))[id] || null;
  return { ...rowToProducto(rows[0], commentMap[id], ratings[rows[0].seller_id]), variants };
}

async function create({ sellerId, categoryId, name, description, price, stock = 1, images, specifications, location }) {
  // Solo con la hora en milisegundos, dos productos publicados en el mismo
  // milisegundo chocaban con la llave única (ER_DUP_ENTRY → error 500).
  const code = `PROD-${Date.now()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
  
  // Si 'images' es un string (una sola imagen base64 directa), la metemos en un array para que sea compatible con tu JSON.parse
  let imagesValue = images;
  if (typeof images === "string") {
    imagesValue = [images];
  } else if (!images || (Array.isArray(images) && images.length === 0)) {
    imagesValue = [];
  }

  const [result] = await pool.query(
    `INSERT INTO products
      (prod_seller_id, prod_cate_id, prod_code, prod_name, prod_description, prod_price, prod_stock,
       prod_images, prod_specifications, prod_location, prod_is_active)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
    [
      sellerId, 
      categoryId, 
      code, 
      name, 
      description, 
      price, 
      stock,
      JSON.stringify(imagesValue), // <-- Usamos la variable formateada de forma segura
      JSON.stringify(specifications || []), 
      location || "Colombia"
    ]
  );
  return result.insertId;
}


async function update(id, updates) {
  const sets = [];
  const params = [];
  if (updates.name !== undefined) { sets.push("prod_name = ?"); params.push(updates.name); }
  if (updates.description !== undefined) { sets.push("prod_description = ?"); params.push(updates.description); }
  if (updates.price !== undefined) { sets.push("prod_price = ?"); params.push(updates.price); }
  if (updates.stock !== undefined) { sets.push("prod_stock = ?"); params.push(updates.stock); }
  if (updates.images !== undefined) { sets.push("prod_images = ?"); params.push(JSON.stringify(updates.images)); }
  if (updates.specifications !== undefined) { sets.push("prod_specifications = ?"); params.push(JSON.stringify(updates.specifications)); }
  if (updates.location !== undefined) { sets.push("prod_location = ?"); params.push(updates.location); }
  if (updates.paquete !== undefined) {
    const pq = updates.paquete || {};
    sets.push("prod_weight_kg = ?", "prod_length_cm = ?", "prod_width_cm = ?", "prod_height_cm = ?");
    params.push(pq.weightKg ?? null, pq.lengthCm ?? null, pq.widthCm ?? null, pq.heightCm ?? null);
  }

  if (updates.estado !== undefined) {
    if (updates.estado === "eliminado") {
      sets.push("prod_deleted_at = NOW()", "prod_is_active = 0");
    } else if (updates.estado === "pausado") {
      sets.push("prod_is_active = 0", "prod_deleted_at = NULL");
    } else if (updates.estado === "activo") {
      sets.push("prod_is_active = 1", "prod_deleted_at = NULL");
    }
  }

  if (sets.length === 0) return;
  params.push(id);
  await pool.query(`UPDATE products SET ${sets.join(", ")} WHERE prod_id = ?`, params);
}

async function softDelete(id) {
  await pool.query(`UPDATE products SET prod_deleted_at = NOW(), prod_is_active = 0 WHERE prod_id = ?`, [id]);
}

// Dueño + si está eliminado (un producto eliminado solo lo toca un admin).
async function getOwner(id) {
  const [rows] = await pool.query(`SELECT prod_seller_id AS seller_id, prod_deleted_at AS deleted_at FROM products WHERE prod_id = ?`, [id]);
  return rows[0] ? { sellerId: rows[0].seller_id, deleted: !!rows[0].deleted_at } : null;
}

async function getOwnerId(id) {
  const [rows] = await pool.query(`SELECT prod_seller_id AS seller_id FROM products WHERE prod_id = ?`, [id]);
  return rows[0] ? rows[0].seller_id : null;
}

async function incrementViews(id) {
  await pool.query(`UPDATE products SET prod_views = prod_views + 1 WHERE prod_id = ?`, [id]);
}

// ¿Este usuario compró (y pagó) el producto?
async function hasPurchased(userId, productId) {
  const [rows] = await pool.query(
    `SELECT 1 FROM order_items oi JOIN orders o ON o.ord_id = oi.oit_order_id
     WHERE o.ord_buyer_id = ? AND oi.oit_product_id = ? AND o.ord_status IN ('PAID','COD_PENDING') LIMIT 1`,
    [userId, productId]
  );
  return rows.length > 0;
}

// Una reseña por usuario y producto: si ya tenía una, se actualiza.
async function saveReview({ productId, userId, content, rating }) {
  const [existing] = await pool.query(
    `SELECT comm_id FROM comments WHERE comm_user_id = ? AND comm_prod_id = ? AND comm_is_active = 1 ORDER BY comm_id LIMIT 1`,
    [userId, productId]
  );
  if (existing.length) {
    await pool.query(`UPDATE comments SET comm_content = ?, comm_rating = ? WHERE comm_id = ?`, [content, rating, existing[0].comm_id]);
    return false;
  }
  await pool.query(
    `INSERT INTO comments (comm_user_id, comm_prod_id, comm_content, comm_rating) VALUES (?, ?, ?, ?)`,
    [userId, productId, content, rating]
  );
  return true;
}

async function countBySeller(sellerId, onlyActive = false) {
  const clause = onlyActive ? "AND prod_is_active = 1 AND prod_deleted_at IS NULL" : "AND prod_deleted_at IS NULL";
  const [rows] = await pool.query(`SELECT COUNT(*) AS c FROM products WHERE prod_seller_id = ? ${clause}`, [sellerId]);
  return rows[0].c;
}

async function countActive() {
  const [rows] = await pool.query(`SELECT COUNT(*) AS c FROM products WHERE prod_is_active = 1 AND prod_deleted_at IS NULL`);
  return rows[0].c;
}

async function topBySeller(sellerId, limit = 5) {
  const [rows] = await pool.query(
    `SELECT prod_name AS name, prod_views AS views, prod_price AS price
     FROM products WHERE prod_seller_id = ? AND prod_deleted_at IS NULL
     ORDER BY prod_views DESC LIMIT ?`,
    [sellerId, limit]
  );
  return rows.map((r) => ({ name: r.name, views: r.views || 0, price: parseFloat(r.price || 0) }));
}

async function totalViewsBySeller(sellerId) {
  const [rows] = await pool.query(`SELECT COALESCE(SUM(prod_views),0) AS total FROM products WHERE prod_seller_id = ? AND prod_deleted_at IS NULL`, [sellerId]);
  return rows[0].total;
}

async function listAllForAdmin() {
  const ids = await orderedIds("p.prod_deleted_at IS NULL");
  const rows = await rowsByIds(ids);
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    price: parseFloat(r.price || 0),
    estado: computeEstado(r),
    stock: Number(r.stock || 0),
    location: r.location || "",
    created_at: r.created_at,
    seller_name: `${r.seller_first_name ?? ""} ${r.seller_last_name ?? ""}`.trim(),
    seller_email: r.seller_email || "",
    category_name: r.category_name || "Otros",
    views: r.views || 0,
  }));
}

async function getStoredImages(id) {
  const [rows] = await pool.query(`SELECT prod_images FROM products WHERE prod_id = ?`, [id]);
  return rows[0] ? parseImages(rows[0].prod_images) : [];
}

module.exports = {
  getStoredImages,
  listAll, findManyByIds, listBySeller, findById, create, update, softDelete, getOwnerId, getOwner, incrementViews,
  hasPurchased, saveReview, countBySeller, countActive, topBySeller, totalViewsBySeller,
  listAllForAdmin, parseImages, firstImage,
};

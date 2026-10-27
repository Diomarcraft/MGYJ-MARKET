const { asyncHandler } = require("../middlewares/error.middleware");
const productModel = require("../models/product.model");
const categoryModel = require("../models/category.model");
const { sanitizeSpecifications } = require("../utils/specifications");
const { parseStock } = require("../services/stock.service");
const imageStore = require("../utils/imageStore");
const productSearch = require("../services/productSearch.service");
const consentModel = require("../models/consent.model");
const notificationModel = require("../models/notification.model");
const legal = require("../config/legal");
const pool = require("../config/database");
const variantsService = require("../services/variants.service");

const MAX_PRICE = 999999999; // COP
const MAX_NAME = 150;         // products.prod_name VARCHAR(150)
const MAX_DESCRIPTION = 5000;
const MAX_LOCATION = 100;
const MAX_REVIEW = 1000;

function badRequest(message) {
  const err = new Error(message);
  err.status = 400;
  err.expose = true;
  return err;
}

// Paquete para cotizar el envío: peso (kg) y medidas (cm). Opcional; si
// se manda, van los cuatro. null = sin datos (se usa un paquete estándar).
function parsePackage(raw) {
  if (raw === undefined) return undefined;
  if (raw === null) return null;
  const vals = [raw.weightKg, raw.lengthCm, raw.widthCm, raw.heightCm];
  if (vals.every((v) => v === undefined || v === null || v === "")) return null;
  const weightKg = Number(raw.weightKg);
  if (!Number.isFinite(weightKg) || weightKg < 0.01 || weightKg > 150) throw badRequest("Peso del paquete: entre 0,01 y 150 kg.");
  const dim = (v, label) => {
    const n = Number(v);
    if (!Number.isInteger(n) || n < 1 || n > 300) throw badRequest(`${label} del paquete: un número entero entre 1 y 300 cm.`);
    return n;
  };
  return {
    weightKg: Math.round(weightKg * 100) / 100,
    lengthCm: dim(raw.lengthCm, "Largo"),
    widthCm: dim(raw.widthCm, "Ancho"),
    heightCm: dim(raw.heightCm, "Alto"),
  };
}

// Precio en pesos: número mayor que cero (nada de 0, negativos ni texto).
function parsePrice(value) {
  const n = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  if (typeof n !== "number" || !Number.isFinite(n) || n < 1 || n > MAX_PRICE) {
    throw badRequest(`El precio debe ser un número entre 1 y ${MAX_PRICE.toLocaleString("es-CO")}.`);
  }
  return Math.round(n * 100) / 100;
}

function parseText(value, { field, max, required = true }) {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text) {
    if (required) throw badRequest(`Falta ${field}.`);
    return "";
  }
  if (text.length > max) throw badRequest(`${field[0].toUpperCase()}${field.slice(1)} admite máximo ${max} caracteres.`);
  return text;
}

// GET /api/products?page=1&limit=20&search=&category=&minPrice=&maxPrice=&sort=
// Catálogo público: el servidor busca, filtra, ordena y pagina; el
// navegador solo recibe la página pedida. sort = relevancia | reciente |
// precio-asc | precio-desc | mas-visto (con búsqueda, por defecto relevancia).
const list = asyncHandler(async (req, res) => {
  const { page, limit, offset, search, category, minPrice, maxPrice, sort } = req.query;
  res.json(await productSearch.search({ page, limit, offset, search, category, minPrice, maxPrice, sort }));
});

// GET /api/products/:id — una publicación (activa o pausada; no eliminada).
const getOne = asyncHandler(async (req, res) => {
  const product = await productModel.findById(req.params.id);
  if (!product || product.estado === "eliminado") return res.status(404).json({ error: "Producto no encontrado." });
  res.json({ product });
});

// GET /api/products/mine — publicaciones del vendedor con sesión (incluye pausadas).
const mine = asyncHandler(async (req, res) => {
  res.json({ products: await productModel.listBySeller(req.userId) });
});

// GET /api/products/seller/:id — perfil público de un vendedor.
const bySeller = asyncHandler(async (req, res) => {
  if (!/^\d+$/.test(String(req.params.id))) return res.status(404).json({ error: "Vendedor no encontrado." });
  res.json({ products: await productModel.listBySeller(req.params.id) });
});

const create = asyncHandler(async (req, res) => {
  const { name, description, price, stock, images, specifications, location, category, categoryId } = req.body;
  if (!name || !description || price === undefined || !images || images.length === 0) {
    return res.status(400).json({ error: "Faltan campos obligatorios del producto." });
  }
  // El vendedor declara que tiene derechos sobre las imágenes y que la
  // información es veraz (derechos de autor y publicidad engañosa).
  if (req.body.contentDeclaration !== true) {
    return res.status(400).json({
      error: "Debes declarar que tienes los derechos sobre las imágenes y que la información del producto es veraz.",
      fields: { contentDeclaration: "Obligatorio." },
    });
  }
  const cleanName = parseText(name, { field: "el nombre", max: MAX_NAME });
  const cleanDescription = parseText(description, { field: "la descripción", max: MAX_DESCRIPTION });
  const cleanLocation = parseText(location, { field: "la ubicación", max: MAX_LOCATION, required: false });
  const cleanPrice = parsePrice(price);

  let catId = categoryId || null;
  if (!catId && category) catId = await categoryModel.findIdBySlug(category);
  if (!catId) return res.status(400).json({ error: "Categoría no válida." });

  // Valida y normaliza (máx. 10, nombre + valor). Lanza 400 si algo falla.
  const cleanSpecs = sanitizeSpecifications(specifications);
  // Variantes (talla, color…): si hay, el stock es la suma de cada combinación.
  const cleanVariants = variantsService.validate(req.body.variants);
  if (cleanVariants && !cleanVariants.items.some((v) => v.stock > 0)) {
    return res.status(400).json({ error: "Pon stock en al menos una combinación." });
  }
  // Unidades que el vendedor tiene para vender (mínimo 1).
  const cleanStock = cleanVariants
    ? cleanVariants.items.reduce((s, v) => s + v.stock, 0)
    : parseStock(stock === undefined ? 1 : stock, { min: 1 });

  const paquete = parsePackage(req.body.paquete);

  // Las imágenes se guardan como archivos; en MySQL solo queda la ruta.
  const storedImages = imageStore.storeImages(images);
  if (storedImages.length === 0) return res.status(400).json({ error: "Agrega al menos una imagen del producto." });

  let id;
  try {
    id = await productModel.create({
      sellerId: req.userId,
      categoryId: catId,
      name: cleanName,
      description: cleanDescription,
      price: cleanPrice,
      stock: cleanStock,
      images: storedImages,
      specifications: cleanSpecs,
      location: cleanLocation,
    });
    if (paquete) await productModel.update(id, { paquete });
  } catch (err) {
    imageStore.deleteUnused(storedImages, []); // no dejar archivos huérfanos
    throw err;
  }

  if (cleanVariants) await variantsService.save(id, cleanVariants);
  productSearch.invalidate();
  await consentModel.record({ userId: req.userId, type: "SELLER_CONTENT", version: legal.SELLER_CONTENT_VERSION, ip: req.ip, referenceId: id });
  const product = await productModel.findById(id);
  res.status(201).json({ product });
});

async function assertOwnerOrAdmin(req, res) {
  const owner = await productModel.getOwner(req.params.id);
  const isAdmin = req.userRole === "admin";
  // Un producto eliminado (por su dueño o por un admin) ya no existe para
  // el vendedor: no puede editarlo ni volver a activarlo.
  if (!owner || (owner.deleted && !isAdmin)) { res.status(404).json({ error: "Producto no encontrado." }); return false; }
  if (String(owner.sellerId) !== String(req.userId) && !isAdmin) {
    res.status(403).json({ error: "No puedes modificar este producto." });
    return false;
  }
  // Un admin actuando sobre el producto de otra persona: queda registrado.
  req.adminOnForeignProduct = isAdmin && String(owner.sellerId) !== String(req.userId);
  return true;
}

function auditForeign(req, accion) {
  if (!req.adminOnForeignProduct) return;
  const detalles = req.body && req.body.estado ? { estado: req.body.estado } : null;
  require("../services/audit.service")
    .registrar({ adminId: req.userId, accion, tipo: "producto", id: req.params.id, detalles, ip: req.ip })
    .catch((err) => console.error("Auditoría:", err.message));
}

const update = asyncHandler(async (req, res) => {
  if (!(await assertOwnerOrAdmin(req, res))) return;
  const updates = { ...req.body };
  // variants: undefined = sin cambios; null o lista vacía = quitar variantes.
  const variantsChanged = updates.variants !== undefined;
  const cleanVariants = variantsChanged ? variantsService.validate(updates.variants) : null;
  delete updates.variants;
  if (cleanVariants) delete updates.stock; // se calcula con las combinaciones
  if (updates.name !== undefined) updates.name = parseText(updates.name, { field: "el nombre", max: MAX_NAME });
  if (updates.description !== undefined) updates.description = parseText(updates.description, { field: "la descripción", max: MAX_DESCRIPTION });
  if (updates.location !== undefined) updates.location = parseText(updates.location, { field: "la ubicación", max: MAX_LOCATION, required: false }) || "Colombia";
  if (updates.price !== undefined) updates.price = parsePrice(updates.price);
  if (updates.estado !== undefined && !["activo", "pausado", "eliminado"].includes(updates.estado)) {
    return res.status(400).json({ error: "Estado de producto inválido." });
  }
  if (updates.specifications !== undefined) {
    // Al editar se reemplaza la lista completa: así se pueden modificar,
    // eliminar o agregar especificaciones (siempre máximo 10).
    updates.specifications = sanitizeSpecifications(updates.specifications);
  }
  if (updates.paquete !== undefined) updates.paquete = parsePackage(updates.paquete);
  if (updates.stock !== undefined) {
    // Al editar se permite 0 (agotado / sin unidades por ahora).
    updates.stock = parseStock(updates.stock, { min: 0 });
  }
  let previousImages = null;
  if (updates.images !== undefined) {
    previousImages = await productModel.getStoredImages(req.params.id);
    updates.images = imageStore.storeImages(updates.images);
    if (updates.images.length === 0) {
      return res.status(400).json({ error: "El producto debe tener al menos una imagen." });
    }
  }
  try {
    await productModel.update(req.params.id, updates);
  } catch (err) {
    if (previousImages) imageStore.deleteUnused(updates.images, previousImages);
    throw err;
  }
  if (previousImages) imageStore.deleteUnused(previousImages, updates.images);
  if (variantsChanged) await variantsService.save(req.params.id, cleanVariants);
  productSearch.invalidate();
  auditForeign(req, "Editar producto de un vendedor");
  const product = await productModel.findById(req.params.id);
  res.json({ product });
});

const remove = asyncHandler(async (req, res) => {
  if (!(await assertOwnerOrAdmin(req, res))) return;
  await productModel.softDelete(req.params.id);
  productSearch.invalidate();
  auditForeign(req, "Eliminar producto de un vendedor");
  res.json({ ok: true });
});

const incrementViews = asyncHandler(async (req, res) => {
  await productModel.incrementViews(req.params.id);
  res.json({ ok: true });
});

// POST /:id/reviews { comment, rating (1-5) } — solo quien compró el
// producto, una reseña por persona (si repite, se actualiza la suya).
// GET /api/products/:id/review-eligibility — ¿puede esta persona opinar?
// Así la pantalla solo muestra el formulario a quien compró el producto.
const reviewEligibility = asyncHandler(async (req, res) => {
  const owner = await productModel.getOwner(req.params.id);
  if (!owner || owner.deleted) return res.status(404).json({ error: "Producto no encontrado." });
  if (String(owner.sellerId) === String(req.userId)) return res.json({ canReview: false, reason: "OWN_PRODUCT" });
  const bought = await productModel.hasPurchased(req.userId, req.params.id);
  res.json({ canReview: bought, reason: bought ? null : "NOT_PURCHASED" });
});

const addReview = asyncHandler(async (req, res) => {
  const comment = parseText(req.body?.comment, { field: "el comentario", max: MAX_REVIEW });
  const rating = Number(req.body?.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return res.status(400).json({ error: "La calificación debe ser de 1 a 5 estrellas." });
  }
  const owner = await productModel.getOwner(req.params.id);
  if (!owner || owner.deleted) return res.status(404).json({ error: "Producto no encontrado." });
  if (String(owner.sellerId) === String(req.userId)) {
    return res.status(403).json({ error: "No puedes reseñar tu propio producto." });
  }
  if (!(await productModel.hasPurchased(req.userId, req.params.id))) {
    return res.status(403).json({ error: "Solo puedes reseñar productos que hayas comprado." });
  }
  await productModel.saveReview({ productId: req.params.id, userId: req.userId, content: comment, rating });
  const product = await productModel.findById(req.params.id);
  res.status(201).json({ product });
});

// POST /api/products/reviews/:reviewId/report { reason } — cualquier
// usuario con sesión puede reportar una reseña falsa u ofensiva. Queda en
// la tabla `reports` y se avisa a los administradores para moderarla.
const reportReview = asyncHandler(async (req, res) => {
  const reviewId = Number(req.params.reviewId);
  const reason = String(req.body?.reason || "").trim().slice(0, 500) || "Sin detalle";
  const [[review]] = await pool.query(
    `SELECT c.comm_id, c.comm_user_id, c.comm_prod_id, p.prod_name FROM comments c JOIN products p ON p.prod_id = c.comm_prod_id
     WHERE c.comm_id = ? AND c.comm_is_active = 1`,
    [reviewId]
  );
  if (!review) return res.status(404).json({ error: "Reseña no encontrada." });
  if (String(review.comm_user_id) === String(req.userId)) {
    return res.status(400).json({ error: "No puedes reportar tu propia reseña; puedes eliminarla." });
  }
  const type = `REVIEW:${reviewId}`;
  const [already] = await pool.query(`SELECT 1 FROM reports WHERE repo_user_id = ? AND repo_type = ? LIMIT 1`, [req.userId, type]);
  if (!already.length) {
    await pool.query(`INSERT INTO reports (repo_user_id, repo_type, repo_description) VALUES (?, ?, ?)`, [req.userId, type, reason]);
    const [admins] = await pool.query(
      `SELECT ur.user_id FROM users_roles ur JOIN roles r ON r.role_id = ur.role_id WHERE r.role_code = 'ADMIN'`
    );
    for (const a of admins) {
      await notificationModel.create({
        userId: a.user_id,
        title: "Reseña reportada",
        content: `Reportaron una reseña de "${review.prod_name}". Revísala en el panel de administración → Reseñas.`,
      }).catch(() => {});
    }
  }
  res.json({ ok: true });
});

// DELETE /api/products/reviews/:reviewId — el autor elimina su propia reseña.
const deleteOwnReview = asyncHandler(async (req, res) => {
  const [result] = await pool.query(
    `UPDATE comments SET comm_is_active = 0, comm_deleted_at = NOW(6)
     WHERE comm_id = ? AND comm_user_id = ? AND comm_is_active = 1`,
    [req.params.reviewId, req.userId]
  );
  if (!result.affectedRows) return res.status(404).json({ error: "Reseña no encontrada." });
  res.json({ ok: true });
});

module.exports = { reviewEligibility, reportReview, deleteOwnReview, list, getOne, mine, bySeller, create, update, remove, incrementViews, addReview };

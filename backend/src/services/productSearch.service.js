const pool = require("../config/database");
const productModel = require("../models/product.model");
const { categoryCodeToSlug } = require("../utils/categories");
const { parseStoredSpecifications } = require("../utils/specifications");
const { buildDoc, prepareQuery, scoreDoc, normalize } = require("../utils/textSearch");

// ============================================================
// Catálogo público: búsqueda, filtros, orden y paginación EN EL SERVIDOR.
//
// Se mantiene en memoria un índice liviano de los productos activos
// (texto normalizado + precio/fecha/vistas, SIN imágenes). Se reconstruye
// al publicar/editar/eliminar un producto y, por si otro proceso cambió
// la base, como máximo cada 60 segundos. Cada búsqueda:
//   1. normaliza la consulta   2. filtra (categoría, precio)
//   3. puntúa relevancia       4. ordena   5. cuenta el total
//   6. corta la página         7. trae de MySQL solo esos productos.
// El navegador recibe únicamente la página pedida.
// ============================================================

const TTL_MS = 60 * 1000;
const MAX_LIMIT = 60;
const DEFAULT_LIMIT = 20;
const SORTS = ["relevancia", "reciente", "precio-asc", "precio-desc", "mas-visto"];

let cache = { at: 0, entries: null };
let building = null;

async function buildIndex() {
  const [rows] = await pool.query(
    `SELECT p.prod_id AS id, p.prod_name AS name, p.prod_description AS description, p.prod_price AS price,
            p.prod_views AS views, p.prod_created_at AS created_at, p.prod_specifications AS specs_json,
            c.cate_code AS category_code, c.cate_name AS category_name,
            u.user_first_name AS first_name, u.user_last_name AS last_name,
            u.user_is_company AS is_company, u.user_company_name AS company_name
     FROM products p
     JOIN categories c ON c.cate_id = p.prod_cate_id
     JOIN users u ON u.user_id = p.prod_seller_id
     WHERE p.prod_deleted_at IS NULL AND p.prod_is_active = 1`
  );
  return rows.map((r) => {
    const slug = categoryCodeToSlug(r.category_code);
    const seller = r.is_company && r.company_name ? r.company_name : `${r.first_name || ""} ${r.last_name || ""}`;
    return {
      id: Number(r.id),
      price: Number(r.price || 0),
      views: Number(r.views || 0),
      createdAt: String(r.created_at || ""),
      category: slug,
      doc: buildDoc({
        name: r.name,
        description: r.description,
        categoryName: r.category_name,
        categorySlug: slug,
        categoryCode: r.category_code,
        specs: parseStoredSpecifications(r.specs_json),
        seller,
      }),
    };
  });
}

async function getIndex() {
  if (cache.entries && Date.now() - cache.at < TTL_MS) return cache.entries;
  if (!building) {
    building = buildIndex()
      .then((entries) => {
        cache = { at: Date.now(), entries };
        return entries;
      })
      .finally(() => { building = null; });
  }
  return building;
}

// Se llama cuando cambia un producto (crear, editar, pausar, eliminar).
function invalidate() {
  cache = { at: 0, entries: null };
}

function toNumber(value) {
  if (value === undefined || value === null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/**
 * @param q { search, category, minPrice, maxPrice, sort, page, limit, offset }
 */
async function search(q = {}) {
  const limit = Math.min(Math.max(parseInt(q.limit, 10) || DEFAULT_LIMIT, 1), MAX_LIMIT);
  // `offset` se acepta por compatibilidad con la versión anterior.
  let page = Math.max(parseInt(q.page, 10) || 1, 1);
  if (q.page === undefined && q.offset !== undefined) page = Math.floor(Math.max(parseInt(q.offset, 10) || 0, 0) / limit) + 1;

  const searchText = String(q.search || "").slice(0, 100);
  const prepared = normalize(searchText) ? prepareQuery(searchText) : null;
  const category = q.category && q.category !== "todos" ? String(q.category) : null;
  const minPrice = toNumber(q.minPrice);
  const maxPrice = toNumber(q.maxPrice);
  let sort = SORTS.includes(q.sort) ? q.sort : null;
  if (!sort) sort = prepared ? "relevancia" : "reciente";
  if (sort === "relevancia" && !prepared) sort = "reciente";

  const index = await getIndex();
  let results = [];
  for (const entry of index) {
    if (category && entry.category !== category) continue;
    if (minPrice !== null && entry.price < minPrice) continue;
    if (maxPrice !== null && entry.price > maxPrice) continue;
    if (prepared) {
      const s = scoreDoc(entry.doc, prepared);
      if (!s) continue;
      results.push({ entry, matched: s.matched, score: s.score });
    } else {
      results.push({ entry, matched: 0, score: 0 });
    }
  }

  const recent = (a, b) => (b.entry.createdAt > a.entry.createdAt ? 1 : b.entry.createdAt < a.entry.createdAt ? -1 : b.entry.id - a.entry.id);
  const comparators = {
    relevancia: (a, b) => b.matched - a.matched || b.score - a.score || b.entry.views - a.entry.views || recent(a, b),
    reciente: recent,
    "precio-asc": (a, b) => a.entry.price - b.entry.price || recent(a, b),
    "precio-desc": (a, b) => b.entry.price - a.entry.price || recent(a, b),
    "mas-visto": (a, b) => b.entry.views - a.entry.views || recent(a, b),
  };
  results.sort(comparators[sort]);

  const total = results.length;
  const totalPages = Math.max(Math.ceil(total / limit), 1);
  const slice = results.slice((page - 1) * limit, page * limit);
  const products = await productModel.findManyByIds(slice.map((r) => r.entry.id));

  return {
    products,
    page,
    limit,
    total,
    totalPages,
    hasMore: page < totalPages,
    sort,
    search: searchText,
  };
}

module.exports = { search, invalidate, getIndex, SORTS };

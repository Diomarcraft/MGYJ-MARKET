// ============================================================
// Vista previa al compartir (WhatsApp, Facebook…) y Google.
//
// WhatsApp y los buscadores no ejecutan el JavaScript de la app: leen el
// HTML que entrega el servidor. Por eso, para /producto/:id, el servidor
// agrega al index.html el título, la descripción y la foto del producto
// (etiquetas Open Graph). También genera /sitemap.xml y /robots.txt.
// ============================================================
const productModel = require("../models/product.model");

const escapeHtml = (text) =>
  String(text ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// Dirección pública del sitio (para enlaces absolutos).
function siteUrl(req) {
  const fromEnv = String(process.env.FRONTEND_URL || process.env.APP_URL || "").trim().replace(/\/+$/, "");
  return fromEnv || `${req.protocol}://${req.get("host")}`;
}

const DEFAULT_META = {
  title: "MGYJ MARKET — Compra y vende en Colombia",
  description: "Compra y vende en toda Colombia. Paga con tarjeta, PSE o Nequi a través de Wompi, o contraentrega.",
};

async function productMeta(req, id) {
  const product = await productModel.findById(id);
  if (!product || product.estado !== "activo") return null;
  const base = siteUrl(req);
  const image = product.images?.[0] || product.image || "";
  const description = String(product.description || "").replace(/\s+/g, " ").trim().slice(0, 180);
  const url = `${base}/producto/${product.id}`;
  const absolute = (src) => (src.startsWith("/uploads/") || src.startsWith("/placeholder") ? base + src : "");
  const images = (product.images || []).map(absolute).filter(Boolean);
  const reviews = product.reviews || [];
  // Datos estructurados (schema.org/Product): Google puede mostrar precio,
  // disponibilidad y estrellas directamente en los resultados.
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    description: description || undefined,
    image: images.length ? images : undefined,
    sku: String(product.id),
    category: product.category || undefined,
    offers: {
      "@type": "Offer",
      url,
      priceCurrency: "COP",
      price: Number(product.price),
      availability: Number(product.stock) > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
      // (Sin itemCondition: la tienda no registra si el producto es nuevo o usado.)
      seller: { "@type": product.sellerInfo?.isCompany ? "Organization" : "Person", name: product.sellerInfo?.name || "MGYJ MARKET" },
    },
    aggregateRating: reviews.length
      ? {
          "@type": "AggregateRating",
          ratingValue: Number((reviews.reduce((s, r) => s + Number(r.rating || 0), 0) / reviews.length).toFixed(1)),
          reviewCount: reviews.length,
        }
      : undefined,
  };
  return {
    title: `${product.name} — $${Number(product.price).toLocaleString("es-CO")} COP · MGYJ MARKET`,
    description: description || DEFAULT_META.description,
    // Las fotos guardadas como archivo se pueden mostrar en la vista
    // previa; las antiguas en base64 no (WhatsApp necesita una URL).
    image: absolute(image),
    url,
    price: product.price,
    jsonLd,
  };
}

// JSON dentro de <script>: se escapan "<" y otros caracteres para que un
// nombre de producto con "</script>" no pueda romper la página.
const safeJson = (obj) => JSON.stringify(obj).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");

function injectMeta(html, meta) {
  const m = { ...DEFAULT_META, ...meta };
  const tags = [
    `<title>${escapeHtml(m.title)}</title>`,
    `<meta name="description" content="${escapeHtml(m.description)}" />`,
    `<meta property="og:site_name" content="MGYJ MARKET" />`,
    `<meta property="og:type" content="${m.price ? "product" : "website"}" />`,
    `<meta property="og:title" content="${escapeHtml(m.title)}" />`,
    `<meta property="og:description" content="${escapeHtml(m.description)}" />`,
    m.url ? `<meta property="og:url" content="${escapeHtml(m.url)}" />` : "",
    m.image ? `<meta property="og:image" content="${escapeHtml(m.image)}" />` : "",
    `<meta name="twitter:card" content="${m.image ? "summary_large_image" : "summary"}" />`,
    m.url ? `<link rel="canonical" href="${escapeHtml(m.url)}" />` : "",
    m.jsonLd ? `<script type="application/ld+json">${safeJson(m.jsonLd)}</script>` : "",
  ].filter(Boolean).join("\n      ");
  // Primero se quitan la descripción y el "noindex" de index.html; si se
  // hiciera después, se borraría la descripción recién puesta.
  return html
    .replace(/<meta name="description"[^>]*>\s*/, "")
    .replace(/<meta name="robots"[^>]*>\s*/, "")
    .replace(/<title>[\s\S]*?<\/title>/, tags);
}

const PRIVATE_PATHS = [
  "/perfil", "/mensajes", "/admin", "/billetera", "/favoritos", "/mis-compras", "/mis-ventas", "/notificaciones",
  "/carrito", "/checkout", "/publicar", "/mis-productos", "/editar-producto", "/mis-estadisticas", "/reset-password", "/api/",
];

function robots(req) {
  return [
    "User-agent: *",
    "Allow: /",
    ...PRIVATE_PATHS.map((p) => `Disallow: ${p}`),
    `Sitemap: ${siteUrl(req)}/sitemap.xml`,
    "",
  ].join("\n");
}

async function sitemap(req) {
  const base = siteUrl(req);
  const index = await require("../services/productSearch.service").getIndex();
  // Fotos de cada producto (solo las guardadas como archivo, con URL pública):
  // así aparecen también en Google Imágenes.
  const ids = index.slice(0, 45000).map((e) => e.id);
  const fotos = new Map();
  if (ids.length) {
    const [rows] = await require("../config/database").query(
      `SELECT prod_id, prod_images FROM products WHERE prod_id IN (?)`,
      [ids]
    );
    for (const r of rows) {
      const list = productModel.parseImages(r.prod_images).filter((src) => String(src).startsWith("/uploads/")).slice(0, 5);
      fotos.set(Number(r.prod_id), list.map((src) => base + src));
    }
  }
  const urls = [
    { loc: `${base}/`, priority: "1.0" },
    ...["terminos", "privacidad", "reembolsos", "cookies"].map((p) => ({ loc: `${base}/${p}`, priority: "0.3" })),
    ...index.slice(0, 45000).map((e) => ({
      loc: `${base}/producto/${e.id}`,
      lastmod: e.createdAt ? String(e.createdAt).slice(0, 10) : null,
      priority: "0.8",
      images: fotos.get(e.id) || [],
    })),
  ];
  const imageTags = (u) => (u.images || []).map((src) => `<image:image><image:loc>${escapeHtml(src)}</image:loc></image:image>`).join("");
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${urls.map((u) => `  <url><loc>${escapeHtml(u.loc)}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ""}<priority>${u.priority}</priority>${imageTags(u)}</url>`).join("\n")}
</urlset>
`;
}

module.exports = { productMeta, injectMeta, robots, sitemap, siteUrl };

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
  return {
    title: `${product.name} — $${Number(product.price).toLocaleString("es-CO")} COP · MGYJ MARKET`,
    description: description || DEFAULT_META.description,
    // Las fotos guardadas como archivo se pueden mostrar en la vista
    // previa; las antiguas en base64 no (WhatsApp necesita una URL).
    image: image.startsWith("/uploads/") || image.startsWith("/placeholder") ? base + image : "",
    url: `${base}/producto/${product.id}`,
    price: product.price,
  };
}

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
  const urls = [
    { loc: `${base}/`, priority: "1.0" },
    ...["terminos", "privacidad", "reembolsos", "cookies"].map((p) => ({ loc: `${base}/${p}`, priority: "0.3" })),
    ...index.slice(0, 45000).map((e) => ({
      loc: `${base}/producto/${e.id}`,
      lastmod: e.createdAt ? String(e.createdAt).slice(0, 10) : null,
      priority: "0.8",
    })),
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${escapeHtml(u.loc)}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ""}<priority>${u.priority}</priority></url>`).join("\n")}
</urlset>
`;
}

module.exports = { productMeta, injectMeta, robots, sitemap, siteUrl };

const pool = require("../config/database");

// ============================================================
// Exportar ventas a Excel (CSV). Pensado para Excel en español:
//  • separador ";" (el que Excel usa con coma decimal),
//  • BOM UTF-8 para que las tildes y la ñ se vean bien,
//  • montos como números enteros (en pesos) para poder sumarlos.
// Cada fila es una línea de venta: un producto, o el envío cobrado.
// ============================================================

const SEP = ";";

function celda(v) {
  if (v === null || v === undefined) return "";
  if (typeof v === "number") return String(v);
  let s = String(v);
  // Evita que Excel interprete una celda como fórmula (=, +, -, @).
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function toCsv(columnas, filas) {
  const lineas = [columnas.map((c) => celda(c.titulo)).join(SEP)];
  for (const f of filas) lineas.push(columnas.map((c) => celda(c.valor(f))).join(SEP));
  return "﻿" + lineas.join("\r\n") + "\r\n";
}

const fechaOk = (s) => (/^\d{4}-\d{2}-\d{2}$/.test(String(s || "")) ? String(s) : null);

const ESTADOS = {
  PENDING_RELEASE: "Pendiente de entrega",
  AVAILABLE: "Disponible",
  WITHDRAWN: "Retirada",
  REVERSED: "Anulada",
  COD_PENDING: "Contraentrega por cobrar",
  COD_SETTLED: "Contraentrega liquidada",
};

/**
 * Líneas de venta. Sin sellerId = todas (para el administrador).
 * `desde` / `hasta`: AAAA-MM-DD (por fecha del pedido).
 */
async function ventas({ sellerId = null, desde = null, hasta = null } = {}) {
  const where = [];
  const params = [];
  if (sellerId) { where.push("s.sale_seller_id = ?"); params.push(sellerId); }
  if (fechaOk(desde)) { where.push("o.ord_created_at >= ?"); params.push(`${desde} 00:00:00`); }
  if (fechaOk(hasta)) { where.push("o.ord_created_at < DATE_ADD(?, INTERVAL 1 DAY)"); params.push(`${hasta} 00:00:00`); }
  const [rows] = await pool.query(
    `SELECT s.sale_id, s.sale_kind, s.sale_status, s.sale_gross_amount, s.sale_commission_rate,
            s.sale_commission_amount, s.sale_net_amount, s.sale_created_at,
            o.ord_id, o.ord_created_at, o.ord_payment_method, o.ord_city, o.ord_region, o.ord_delivered_at,
            oi.oit_quantity, oi.oit_unit_price, oi.oit_variant_label,
            p.prod_name,
            CONCAT(b.user_first_name, ' ', b.user_last_name) AS comprador,
            CONCAT(v.user_first_name, ' ', v.user_last_name) AS vendedor, v.user_email AS vendedor_correo,
            v.user_document_number AS vendedor_documento
     FROM seller_sales s
     JOIN orders o ON o.ord_id = s.sale_order_id
     LEFT JOIN order_items oi ON oi.oit_id = s.sale_order_item_id
     LEFT JOIN products p ON p.prod_id = oi.oit_product_id
     LEFT JOIN users b ON b.user_id = s.sale_buyer_id
     LEFT JOIN users v ON v.user_id = s.sale_seller_id
     ${where.length ? "WHERE " + where.join(" AND ") : ""}
     ORDER BY o.ord_created_at DESC, s.sale_id DESC
     LIMIT 50000`,
    params
  );
  return rows;
}

const COLUMNAS_BASE = [
  { titulo: "Fecha del pedido", valor: (r) => String(r.ord_created_at).slice(0, 16) },
  { titulo: "Pedido", valor: (r) => Number(r.ord_id) },
  { titulo: "Concepto", valor: (r) => (r.sale_kind === "SHIPPING" ? "Envío" : "Producto") },
  { titulo: "Producto", valor: (r) => (r.sale_kind === "SHIPPING" ? "Envío del pedido" : `${r.prod_name || ""}${r.oit_variant_label ? ` (${r.oit_variant_label})` : ""}`) },
  { titulo: "Cantidad", valor: (r) => (r.oit_quantity ? Number(r.oit_quantity) : "") },
  { titulo: "Precio unitario", valor: (r) => (r.oit_unit_price ? Number(r.oit_unit_price) : "") },
  { titulo: "Valor bruto", valor: (r) => Number(r.sale_gross_amount) },
  { titulo: "Comisión %", valor: (r) => Number((Number(r.sale_commission_rate) * 100).toFixed(2)) },
  { titulo: "Comisión MGYJ", valor: (r) => Number(r.sale_commission_amount) },
  { titulo: "Neto vendedor", valor: (r) => Number(r.sale_net_amount) },
  { titulo: "Pago", valor: (r) => (r.ord_payment_method === "COD" ? "Contraentrega" : "En línea") },
  { titulo: "Estado", valor: (r) => ESTADOS[r.sale_status] || r.sale_status },
  { titulo: "Entregado", valor: (r) => (r.ord_delivered_at ? String(r.ord_delivered_at).slice(0, 10) : "") },
  { titulo: "Comprador", valor: (r) => r.comprador || "" },
  { titulo: "Ciudad", valor: (r) => [r.ord_city, r.ord_region].filter(Boolean).join(", ") },
];

const COLUMNAS_ADMIN = [
  ...COLUMNAS_BASE.slice(0, 3),
  { titulo: "Vendedor", valor: (r) => r.vendedor || "" },
  { titulo: "Correo vendedor", valor: (r) => r.vendedor_correo || "" },
  { titulo: "Documento vendedor", valor: (r) => r.vendedor_documento || "" },
  ...COLUMNAS_BASE.slice(3),
];

async function csvVendedor(sellerId, filtros) {
  return toCsv(COLUMNAS_BASE, await ventas({ ...filtros, sellerId }));
}

async function csvAdmin(filtros) {
  return toCsv(COLUMNAS_ADMIN, await ventas(filtros));
}

function nombreArchivo(prefijo, { desde, hasta } = {}) {
  const rango = [fechaOk(desde), fechaOk(hasta)].filter(Boolean).join("_a_");
  return `${prefijo}${rango ? `_${rango}` : ""}_${new Date().toISOString().slice(0, 10)}.csv`;
}

module.exports = { csvVendedor, csvAdmin, toCsv, celda, nombreArchivo };

-- ============================================================
-- ÍNDICE DE RENDIMIENTO (opcional pero recomendado)
-- Acelera la consulta que ordena los productos por fecha y evita
-- que MySQL tenga que hacer "filesort" incluso en la versión
-- liviana de la consulta (sin las imágenes).
-- Seguro de ejecutar aunque ya exista: si da error "Duplicate key
-- name", significa que ya estaba creado y puedes ignorarlo.
-- ============================================================

CREATE INDEX idx_products_deleted_created
  ON products (prod_deleted_at, prod_created_at);

-- ============================================================
-- 19: Variantes de producto (talla, color…), con stock por combinación.
-- ADITIVO e idempotente:  cd backend && npm run db:migrate
--
-- Un producto puede tener hasta dos características (prod_variant_label1/2,
-- p. ej. "Talla" y "Color"). Cada combinación es una fila de
-- product_variants con su stock. Si hay variantes, prod_stock es la suma.
-- Carrito y pedido guardan qué variante se eligió (0 / NULL = ninguna).
-- ============================================================
SET NAMES utf8mb4;
USE mgyj_market_db;

CREATE TABLE IF NOT EXISTS product_variants (
  pvar_id BIGINT NOT NULL AUTO_INCREMENT,
  pvar_prod_id BIGINT NOT NULL,
  pvar_value1 VARCHAR(40) NOT NULL,
  pvar_value2 VARCHAR(40) NOT NULL DEFAULT '',
  pvar_stock INT NOT NULL DEFAULT 0,
  pvar_is_active TINYINT(1) NOT NULL DEFAULT 1,
  PRIMARY KEY (pvar_id),
  UNIQUE KEY pvar_combo_uq (pvar_prod_id, pvar_value1, pvar_value2),
  CONSTRAINT fk_pvar_prod FOREIGN KEY (pvar_prod_id) REFERENCES products(prod_id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT pvar_stock_chk CHECK (pvar_stock >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET @col := (SELECT COUNT(*) FROM information_schema.columns
             WHERE table_schema = DATABASE() AND table_name = 'products' AND column_name = 'prod_variant_label1');
SET @sql := IF(@col = 0,
  'ALTER TABLE products ADD COLUMN prod_variant_label1 VARCHAR(30) NULL, ADD COLUMN prod_variant_label2 VARCHAR(30) NULL',
  'SELECT ''prod_variant_label1 ya existe''');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- Carrito: la misma prenda en dos tallas son dos líneas distintas.
SET @col := (SELECT COUNT(*) FROM information_schema.columns
             WHERE table_schema = DATABASE() AND table_name = 'cart_items' AND column_name = 'cari_variant_id');
SET @sql := IF(@col = 0,
  'ALTER TABLE cart_items ADD COLUMN cari_variant_id BIGINT NOT NULL DEFAULT 0 AFTER cari_prod_id,
     DROP INDEX cari_cart_id, ADD UNIQUE KEY cari_cart_prod_var_uq (cari_cart_id, cari_prod_id, cari_variant_id)',
  'SELECT ''cari_variant_id ya existe''');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @col := (SELECT COUNT(*) FROM information_schema.columns
             WHERE table_schema = DATABASE() AND table_name = 'order_items' AND column_name = 'oit_variant_id');
SET @sql := IF(@col = 0,
  'ALTER TABLE order_items ADD COLUMN oit_variant_id BIGINT NULL AFTER oit_product_id, ADD COLUMN oit_variant_label VARCHAR(90) NULL AFTER oit_variant_id',
  'SELECT ''oit_variant_id ya existe''');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

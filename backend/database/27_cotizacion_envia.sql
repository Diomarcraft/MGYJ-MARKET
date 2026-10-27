-- ============================================================
-- 27: Cotización de envíos con transportadoras (Envia.com).
-- • products: peso (kg) y medidas (cm) del paquete, para cotizar.
-- • order_shipping_charges: transportadora y servicio que eligió el
--   comprador, para que el vendedor despache con esa.
-- ADITIVO e idempotente:  cd backend && npm run db:migrate
-- ============================================================
SET NAMES utf8mb4;
USE mgyj_market_db;

SET @col := (SELECT COUNT(*) FROM information_schema.columns
             WHERE table_schema = DATABASE() AND table_name = 'products' AND column_name = 'prod_weight_kg');
SET @sql := IF(@col = 0,
  'ALTER TABLE products
     ADD COLUMN prod_weight_kg DECIMAL(6,2) NULL,
     ADD COLUMN prod_length_cm SMALLINT NULL,
     ADD COLUMN prod_width_cm SMALLINT NULL,
     ADD COLUMN prod_height_cm SMALLINT NULL',
  'SELECT ''prod_weight_kg ya existe''');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @col := (SELECT COUNT(*) FROM information_schema.columns
             WHERE table_schema = DATABASE() AND table_name = 'order_shipping_charges' AND column_name = 'osc_carrier');
SET @sql := IF(@col = 0,
  'ALTER TABLE order_shipping_charges
     ADD COLUMN osc_carrier VARCHAR(40) NULL,
     ADD COLUMN osc_service VARCHAR(80) NULL,
     ADD COLUMN osc_days VARCHAR(40) NULL',
  'SELECT ''osc_carrier ya existe''');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

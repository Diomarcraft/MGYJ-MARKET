-- ============================================================
-- 14: Envíos con seguimiento.
-- ADITIVO e idempotente:  cd backend && npm run db:migrate
--
-- Un pedido puede tener productos de varios vendedores: cada vendedor
-- marca como enviada SU parte (transportadora + número de guía).
-- Además el pedido guarda el teléfono y el departamento de entrega
-- (antes solo se enviaban a Wompi).
-- ============================================================
SET NAMES utf8mb4;
USE mgyj_market_db;

SET @col := (SELECT COUNT(*) FROM information_schema.columns
             WHERE table_schema = DATABASE() AND table_name = 'orders' AND column_name = 'ord_phone');
SET @sql := IF(@col = 0,
  'ALTER TABLE orders ADD COLUMN ord_phone VARCHAR(20) NULL AFTER ord_city, ADD COLUMN ord_region VARCHAR(100) NULL AFTER ord_phone',
  'SELECT ''ord_phone ya existe''');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

CREATE TABLE IF NOT EXISTS order_shipments (
  shp_id BIGINT AUTO_INCREMENT PRIMARY KEY,
  shp_order_id BIGINT NOT NULL,
  shp_seller_id BIGINT NOT NULL,
  shp_carrier VARCHAR(60) NOT NULL,
  shp_tracking_number VARCHAR(60) NULL,
  shp_note VARCHAR(255) NULL,
  shp_shipped_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  UNIQUE KEY shp_order_seller_uq (shp_order_id, shp_seller_id),
  KEY shp_seller_idx (shp_seller_id),
  CONSTRAINT fk_shp_order FOREIGN KEY (shp_order_id) REFERENCES orders(ord_id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_shp_seller FOREIGN KEY (shp_seller_id) REFERENCES users(user_id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

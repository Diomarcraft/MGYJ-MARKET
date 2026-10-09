-- ============================================================
-- 18: Costo de envío por vendedor.
-- ADITIVO e idempotente:  cd backend && npm run db:migrate
--
-- • seller_shipping: tarifa nacional, local (misma ciudad) y "gratis
--   desde" que define cada vendedor (si no hay fila, rige la del .env).
-- • order_shipping_charges: cuánto envío cobró cada vendedor en un pedido.
-- • seller_sales.sale_kind: 'SHIPPING' = el envío que se le paga al
--   vendedor (sin comisión). Esas filas no tienen línea de producto,
--   por eso sale_order_item_id pasa a admitir NULL.
-- ============================================================
SET NAMES utf8mb4;
USE mgyj_market_db;

CREATE TABLE IF NOT EXISTS seller_shipping (
  ssh_seller_id BIGINT NOT NULL,
  ssh_national_cop INT NOT NULL,
  ssh_local_cop INT NOT NULL,
  ssh_free_from_cop INT NULL,
  ssh_updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (ssh_seller_id),
  CONSTRAINT fk_ssh_seller FOREIGN KEY (ssh_seller_id) REFERENCES users(user_id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS order_shipping_charges (
  osc_order_id BIGINT NOT NULL,
  osc_seller_id BIGINT NOT NULL,
  osc_amount INT NOT NULL,
  osc_rule VARCHAR(12) NOT NULL,
  PRIMARY KEY (osc_order_id, osc_seller_id),
  CONSTRAINT fk_osc_order FOREIGN KEY (osc_order_id) REFERENCES orders(ord_id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_osc_seller FOREIGN KEY (osc_seller_id) REFERENCES users(user_id) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET @col := (SELECT COUNT(*) FROM information_schema.columns
             WHERE table_schema = DATABASE() AND table_name = 'seller_sales' AND column_name = 'sale_kind');
SET @sql := IF(@col = 0,
  'ALTER TABLE seller_sales
     MODIFY sale_order_item_id BIGINT NULL,
     ADD COLUMN sale_kind VARCHAR(10) NOT NULL DEFAULT ''ITEM'' AFTER sale_order_item_id,
     ADD KEY sale_kind_idx (sale_order_id, sale_seller_id, sale_kind)',
  'SELECT ''sale_kind ya existe''');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

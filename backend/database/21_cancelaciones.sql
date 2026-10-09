-- ============================================================
-- 21: El comprador cancela un pedido pagado ANTES de que se envíe.
-- ADITIVO e idempotente:  cd backend && npm run db:migrate
--
-- La venta se anula en la billetera del vendedor y el stock vuelve al
-- instante; la devolución del dinero queda en order_refunds para que el
-- administrador la haga (Wompi no ofrece devoluciones automáticas para
-- todos los medios) y anote el comprobante.
-- ============================================================
SET NAMES utf8mb4;
USE mgyj_market_db;

SET @col := (SELECT COUNT(*) FROM information_schema.columns
             WHERE table_schema = DATABASE() AND table_name = 'orders' AND column_name = 'ord_cancelled_at');
SET @sql := IF(@col = 0,
  'ALTER TABLE orders ADD COLUMN ord_cancelled_at DATETIME(6) NULL, ADD COLUMN ord_cancel_reason VARCHAR(255) NULL',
  'SELECT ''ord_cancelled_at ya existe''');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

CREATE TABLE IF NOT EXISTS order_refunds (
  oref_id BIGINT NOT NULL AUTO_INCREMENT,
  oref_order_id BIGINT NOT NULL,
  oref_buyer_id BIGINT NOT NULL,
  oref_amount BIGINT NOT NULL,
  oref_origin VARCHAR(20) NOT NULL,
  oref_status ENUM('PENDING','DONE') NOT NULL DEFAULT 'PENDING',
  oref_reference VARCHAR(100) NULL,
  oref_processed_by BIGINT NULL,
  oref_processed_at DATETIME(6) NULL,
  oref_created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (oref_id),
  UNIQUE KEY oref_order_origin_uq (oref_order_id, oref_origin),
  KEY oref_status_idx (oref_status),
  CONSTRAINT fk_oref_order FOREIGN KEY (oref_order_id) REFERENCES orders(ord_id) ON UPDATE CASCADE,
  CONSTRAINT fk_oref_buyer FOREIGN KEY (oref_buyer_id) REFERENCES users(user_id) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

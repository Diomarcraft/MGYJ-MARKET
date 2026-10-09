-- ============================================================
-- 22: Cupones de descuento (los crea el administrador).
-- ADITIVO e idempotente:  cd backend && npm run db:migrate
--
-- El descuento lo asume la plataforma: el vendedor recibe su venta
-- completa. Solo para pagos en línea. Un uso queda "apartado" (PENDING)
-- mientras el pedido espera el pago; si el pago falla, vence o se
-- cancela el pedido, se libera (RELEASED).
-- ============================================================
SET NAMES utf8mb4;
USE mgyj_market_db;

CREATE TABLE IF NOT EXISTS coupons (
  cpn_id BIGINT NOT NULL AUTO_INCREMENT,
  cpn_code VARCHAR(30) NOT NULL,
  cpn_description VARCHAR(150) NULL,
  cpn_type ENUM('PERCENT','FIXED') NOT NULL,
  cpn_value INT NOT NULL,
  cpn_min_subtotal INT NOT NULL DEFAULT 0,
  cpn_max_discount INT NULL,
  cpn_starts_at DATETIME(6) NULL,
  cpn_ends_at DATETIME(6) NULL,
  cpn_max_uses INT NULL,
  cpn_max_uses_per_user INT NOT NULL DEFAULT 1,
  cpn_is_active TINYINT(1) NOT NULL DEFAULT 1,
  cpn_created_by BIGINT NULL,
  cpn_created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (cpn_id),
  UNIQUE KEY cpn_code_uq (cpn_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS coupon_redemptions (
  cred_id BIGINT NOT NULL AUTO_INCREMENT,
  cred_coupon_id BIGINT NOT NULL,
  cred_user_id BIGINT NOT NULL,
  cred_order_id BIGINT NOT NULL,
  cred_amount INT NOT NULL,
  cred_status ENUM('PENDING','USED','RELEASED') NOT NULL DEFAULT 'PENDING',
  cred_created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (cred_id),
  UNIQUE KEY cred_order_uq (cred_order_id),
  KEY cred_coupon_status_idx (cred_coupon_id, cred_status),
  KEY cred_user_idx (cred_user_id, cred_coupon_id),
  CONSTRAINT fk_cred_coupon FOREIGN KEY (cred_coupon_id) REFERENCES coupons(cpn_id) ON UPDATE CASCADE,
  CONSTRAINT fk_cred_order FOREIGN KEY (cred_order_id) REFERENCES orders(ord_id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET @col := (SELECT COUNT(*) FROM information_schema.columns
             WHERE table_schema = DATABASE() AND table_name = 'orders' AND column_name = 'ord_discount');
SET @sql := IF(@col = 0,
  'ALTER TABLE orders ADD COLUMN ord_discount BIGINT NOT NULL DEFAULT 0 AFTER ord_shipping',
  'SELECT ''ord_discount ya existe''');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

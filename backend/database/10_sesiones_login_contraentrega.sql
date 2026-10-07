-- ============================================================
-- 10: Sesiones, protección del inicio de sesión y contraentrega.
--
-- Ejecutar DESPUÉS de 09_stock_ratings_claims.sql. Es ADITIVO e
-- idempotente: no borra tablas, columnas ni datos, y se puede correr
-- más de una vez sin error (cada cambio comprueba si ya existe).
--
--   Opción A (recomendada):  cd backend && npm run db:migrate
--   Opción B: ejecutarlo en phpMyAdmin / MySQL Workbench.
-- ============================================================
USE mgyj_market_db;

-- ------------------------------------------------------------
-- 1) Versión de sesión. Cada JWT lleva la versión vigente del usuario;
--    al cambiar o restablecer la contraseña se incrementa y todos los
--    tokens emitidos antes dejan de servir (se cierran las sesiones).
-- ------------------------------------------------------------
SET @col := (SELECT COUNT(*) FROM information_schema.columns
             WHERE table_schema = DATABASE() AND table_name = 'accesses' AND column_name = 'acce_token_version');
SET @sql := IF(@col = 0,
  'ALTER TABLE accesses ADD COLUMN acce_token_version INT NOT NULL DEFAULT 0 AFTER acce_password_changed_at',
  'SELECT ''acce_token_version ya existe''');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ------------------------------------------------------------
-- 2) Intentos de inicio de sesión (éxitos y fallos) por cuenta e IP.
--    Permite bloquear a quien ataca (su IP, o su IP + esa cuenta) sin
--    bloquear al dueño legítimo de la cuenta. Ver
--    src/services/loginGuard.service.js. Se depura sola (90 días).
--    lgat_identifier_hash = SHA-256 del usuario/correo escrito (así
--    también se cuentan intentos contra cuentas que no existen, sin
--    guardar el texto).
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS login_attempts (
  lgat_id BIGINT AUTO_INCREMENT PRIMARY KEY,
  lgat_acce_id BIGINT NULL,
  lgat_identifier_hash CHAR(64) NOT NULL,
  lgat_ip VARCHAR(45) NOT NULL,
  lgat_success TINYINT NOT NULL DEFAULT 0,
  lgat_created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  KEY lgat_acce_time_idx (lgat_acce_id, lgat_created_at),
  KEY lgat_ip_time_idx (lgat_ip, lgat_created_at),
  KEY lgat_ident_ip_time_idx (lgat_identifier_hash, lgat_ip, lgat_created_at),
  CONSTRAINT fk_lgat_access FOREIGN KEY (lgat_acce_id) REFERENCES accesses(acce_id)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ------------------------------------------------------------
-- 3) Contraentrega. No necesita tablas nuevas: las ventas contraentrega
--    se registran en seller_sales (columnas VARCHAR ya existentes) con
--      sale_payment_status = 'COD'
--      sale_status         = 'COD_PENDING'  (el vendedor aún no cobra)
--                          → 'COD_SETTLED'  (entregada: se descuenta la
--                                            comisión de su billetera)
--                          → 'REVERSED'     (cancelada / reembolsada)
--    Índice para encontrarlas rápido al liquidarlas:
-- ------------------------------------------------------------
SET @idx := (SELECT COUNT(*) FROM information_schema.statistics
             WHERE table_schema = DATABASE() AND table_name = 'seller_sales' AND index_name = 'sale_order_status_idx');
SET @sql := IF(@idx = 0,
  'ALTER TABLE seller_sales ADD KEY sale_order_status_idx (sale_order_id, sale_status)',
  'SELECT ''sale_order_status_idx ya existe''');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ============================================================
-- 15: Verificación en dos pasos (código de 6 dígitos de una app como
-- Google Authenticator / Microsoft Authenticator). Pensada para los
-- administradores. ADITIVO e idempotente:  cd backend && npm run db:migrate
--
-- El secreto se guarda CIFRADO (AES-256-GCM con PAYOUT_ENCRYPTION_KEY).
-- Los códigos de respaldo se guardan como hash SHA-256 (un solo uso).
-- ============================================================
SET NAMES utf8mb4;
USE mgyj_market_db;

SET @col := (SELECT COUNT(*) FROM information_schema.columns
             WHERE table_schema = DATABASE() AND table_name = 'accesses' AND column_name = 'acce_totp_secret');
SET @sql := IF(@col = 0,
  'ALTER TABLE accesses
     ADD COLUMN acce_totp_secret VARCHAR(255) NULL,
     ADD COLUMN acce_totp_enabled TINYINT(1) NOT NULL DEFAULT 0,
     ADD COLUMN acce_totp_last_step BIGINT NULL,
     ADD COLUMN acce_totp_recovery TEXT NULL',
  'SELECT ''acce_totp_secret ya existe''');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

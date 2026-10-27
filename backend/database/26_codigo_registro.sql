-- ============================================================
-- 26: Código de verificación que se envía al correo al crear la cuenta.
-- Solo se guarda el hash del código; vence a los 15 minutos.
-- ADITIVO e idempotente:  cd backend && npm run db:migrate
-- ============================================================
SET NAMES utf8mb4;
USE mgyj_market_db;

CREATE TABLE IF NOT EXISTS email_verification_codes (
  evco_id         BIGINT NOT NULL AUTO_INCREMENT,
  evco_email      VARCHAR(150) COLLATE utf8mb4_unicode_ci NOT NULL,
  evco_code_hash  CHAR(64) NOT NULL,
  evco_attempts   TINYINT NOT NULL DEFAULT 0,
  evco_expires_at DATETIME(6) NOT NULL,
  evco_created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (evco_id),
  KEY evco_email (evco_email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

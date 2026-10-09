-- ============================================================
-- 17: Verificación de identidad de vendedores (antes del primer retiro).
-- ADITIVO e idempotente:  cd backend && npm run db:migrate
--
-- Las fotos del documento NO se guardan aquí ni en /uploads (público):
-- van cifradas a una carpeta privada; aquí solo queda el nombre del archivo.
-- ============================================================
SET NAMES utf8mb4;
USE mgyj_market_db;

CREATE TABLE IF NOT EXISTS seller_verifications (
  sver_id BIGINT NOT NULL AUTO_INCREMENT,
  sver_user_id BIGINT NOT NULL,
  sver_status ENUM('PENDING','APPROVED','REJECTED') NOT NULL DEFAULT 'PENDING',
  sver_full_name VARCHAR(150) NOT NULL,
  sver_doc_type VARCHAR(20) NOT NULL,
  sver_doc_number VARCHAR(30) NOT NULL,
  sver_front_file VARCHAR(80) NOT NULL,
  sver_back_file VARCHAR(80) NULL,
  sver_rut_file VARCHAR(80) NULL,
  sver_review_note VARCHAR(500) NULL,
  sver_reviewed_by BIGINT NULL,
  sver_reviewed_at DATETIME(6) NULL,
  sver_created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (sver_id),
  KEY sver_user_idx (sver_user_id, sver_id),
  KEY sver_status_idx (sver_status),
  CONSTRAINT fk_sver_user FOREIGN KEY (sver_user_id) REFERENCES users(user_id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

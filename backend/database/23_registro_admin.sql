-- ============================================================
-- 23: Registro de acciones de los administradores (auditoría).
-- Quién hizo qué y cuándo: aprobar verificaciones, marcar devoluciones,
-- cambiar roles, comisiones, cupones… ADITIVO e idempotente.
-- ============================================================
SET NAMES utf8mb4;
USE mgyj_market_db;

CREATE TABLE IF NOT EXISTS admin_audit_log (
  aud_id BIGINT NOT NULL AUTO_INCREMENT,
  aud_admin_id BIGINT NOT NULL,
  aud_action VARCHAR(60) NOT NULL,
  aud_target_type VARCHAR(30) NULL,
  aud_target_id VARCHAR(40) NULL,
  aud_details TEXT NULL,
  aud_ip VARCHAR(45) NULL,
  aud_created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (aud_id),
  KEY aud_admin_idx (aud_admin_id, aud_id),
  KEY aud_created_idx (aud_created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

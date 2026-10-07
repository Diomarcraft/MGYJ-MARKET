-- ============================================================
-- 11: Reparación de textos con tildes y registro de consentimientos.
--
-- Ejecutar DESPUÉS de 10_sesiones_login_contraentrega.sql. Es ADITIVO
-- e idempotente (se puede correr varias veces):
--   cd backend && npm run db:migrate
-- ============================================================
SET NAMES utf8mb4;
USE mgyj_market_db;

-- ------------------------------------------------------------
-- 1) Textos dañados. El script 01 se importó una vez sin indicar la
--    codificación (sin SET NAMES utf8mb4) y las tildes quedaron
--    guardadas como "??" ("C??dula de ciudadan??a", "Electr??nica").
--    Solo se corrigen las filas que siguen dañadas.
-- ------------------------------------------------------------
UPDATE document_types SET doty_description = 'Cédula de ciudadanía'
 WHERE doty_code = 'CC' AND doty_description LIKE '%??%';
UPDATE document_types SET doty_description = 'Cédula de extranjería'
 WHERE doty_code = 'CE' AND doty_description LIKE '%??%';
UPDATE categories SET cate_name = 'Electrónica'
 WHERE cate_code = 'ELEC' AND cate_name LIKE '%??%';
UPDATE categories SET cate_description = 'Productos electrónicos'
 WHERE cate_code = 'ELEC' AND cate_description LIKE '%??%';
UPDATE categories SET cate_description = 'Artículos deportivos'
 WHERE cate_code = 'DEPO' AND cate_description LIKE '%??%';

-- ------------------------------------------------------------
-- 2) Consentimientos (Ley 1581 de 2012: la autorización para tratar
--    datos personales debe poder demostrarse). Cada aceptación queda
--    con su tipo, la versión del documento aceptado, la fecha y la IP.
--      TERMS    → Términos y condiciones
--      PRIVACY  → Política de privacidad / tratamiento de datos
--      SELLER_CONTENT → el vendedor declara que tiene derechos sobre las
--                       imágenes y que la información publicada es veraz
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS user_consents (
  cons_id BIGINT AUTO_INCREMENT PRIMARY KEY,
  cons_user_id BIGINT NOT NULL,
  cons_type VARCHAR(40) NOT NULL,
  cons_version VARCHAR(20) NOT NULL,
  cons_reference_id BIGINT NULL,
  cons_ip VARCHAR(45) NULL,
  cons_created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  KEY cons_user_type_idx (cons_user_id, cons_type),
  CONSTRAINT fk_cons_user FOREIGN KEY (cons_user_id) REFERENCES users(user_id)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- 12: Ubicación de los usuarios (departamento, municipio y dirección).
--
-- Ejecutar DESPUÉS de 11_textos_consentimientos.sql. ADITIVO e
-- idempotente:  cd backend && npm run db:migrate
-- La lista de departamentos y municipios es la DIVIPOLA del DANE
-- (backend/src/data/colombia.json); aquí se guarda el nombre y el
-- código DANE del municipio elegido.
-- Los usuarios que ya existían quedan con estos campos vacíos y los
-- pueden completar en "Mi perfil".
-- ============================================================
SET NAMES utf8mb4;
USE mgyj_market_db;

SET @col := (SELECT COUNT(*) FROM information_schema.columns
             WHERE table_schema = DATABASE() AND table_name = 'users' AND column_name = 'user_department');
SET @sql := IF(@col = 0,
  'ALTER TABLE users
     ADD COLUMN user_department VARCHAR(100) NULL AFTER user_phone_number,
     ADD COLUMN user_city VARCHAR(100) NULL AFTER user_department,
     ADD COLUMN user_city_dane_code VARCHAR(10) NULL AFTER user_city,
     ADD COLUMN user_address VARCHAR(200) NULL AFTER user_city_dane_code',
  'SELECT ''columnas de ubicación ya existen''');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

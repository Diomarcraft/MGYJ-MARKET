-- ============================================================
-- 16: Política de contraseñas — historial para no repetir las
-- últimas 3 (se guardan solo sus HASH bcrypt, nunca el texto).
-- ADITIVO e idempotente:  cd backend && npm run db:migrate
-- ============================================================
SET NAMES utf8mb4;
USE mgyj_market_db;

SET @col := (SELECT COUNT(*) FROM information_schema.columns
             WHERE table_schema = DATABASE() AND table_name = 'accesses' AND column_name = 'acce_password_history');
SET @sql := IF(@col = 0,
  'ALTER TABLE accesses ADD COLUMN acce_password_history TEXT NULL',
  'SELECT ''acce_password_history ya existe''');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ============================================================
-- 24: Avisos por WhatsApp (opcional). Solo a quien lo active en su
-- perfil (consentimiento, Ley 1581 y reglas de WhatsApp).
-- ADITIVO e idempotente:  cd backend && npm run db:migrate
-- ============================================================
SET NAMES utf8mb4;
USE mgyj_market_db;

SET @col := (SELECT COUNT(*) FROM information_schema.columns
             WHERE table_schema = DATABASE() AND table_name = 'users' AND column_name = 'user_whatsapp_opt_in');
SET @sql := IF(@col = 0,
  'ALTER TABLE users ADD COLUMN user_whatsapp_opt_in TINYINT(1) NOT NULL DEFAULT 0, ADD COLUMN user_whatsapp_opt_in_at DATETIME(6) NULL',
  'SELECT ''user_whatsapp_opt_in ya existe''');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

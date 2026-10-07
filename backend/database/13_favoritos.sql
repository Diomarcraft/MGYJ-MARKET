-- ============================================================
-- 13: Favoritos ("guardar para después").
-- ADITIVO e idempotente:  cd backend && npm run db:migrate
-- ============================================================
SET NAMES utf8mb4;
USE mgyj_market_db;

CREATE TABLE IF NOT EXISTS user_favorites (
  fav_user_id BIGINT NOT NULL,
  fav_prod_id BIGINT NOT NULL,
  fav_created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (fav_user_id, fav_prod_id),
  KEY fav_prod_idx (fav_prod_id),
  CONSTRAINT fk_fav_user FOREIGN KEY (fav_user_id) REFERENCES users(user_id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_fav_prod FOREIGN KEY (fav_prod_id) REFERENCES products(prod_id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

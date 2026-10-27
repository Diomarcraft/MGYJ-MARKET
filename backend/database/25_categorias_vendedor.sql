-- ============================================================
-- 25: Categorías que el vendedor elige para su perfil (puede elegir
-- varias). Si no elige ninguna, el perfil muestra las de sus productos.
-- ADITIVO e idempotente:  cd backend && npm run db:migrate
-- ============================================================
SET NAMES utf8mb4;
USE mgyj_market_db;

CREATE TABLE IF NOT EXISTS seller_categories (
  seca_user_id    BIGINT NOT NULL,
  seca_cate_id    BIGINT NOT NULL,
  seca_created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (seca_user_id, seca_cate_id),
  KEY seca_cate_id (seca_cate_id),
  CONSTRAINT seller_categories_user_fk FOREIGN KEY (seca_user_id) REFERENCES users (user_id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT seller_categories_cate_fk FOREIGN KEY (seca_cate_id) REFERENCES categories (cate_id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

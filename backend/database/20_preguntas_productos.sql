-- ============================================================
-- 20: Preguntas públicas en los productos (como en otros marketplaces):
-- cualquiera las ve; el vendedor responde una vez y queda para todos.
-- ADITIVO e idempotente:  cd backend && npm run db:migrate
-- ============================================================
SET NAMES utf8mb4;
USE mgyj_market_db;

CREATE TABLE IF NOT EXISTS product_questions (
  pq_id BIGINT NOT NULL AUTO_INCREMENT,
  pq_prod_id BIGINT NOT NULL,
  pq_user_id BIGINT NOT NULL,
  pq_question VARCHAR(500) NOT NULL,
  pq_answer VARCHAR(1000) NULL,
  pq_answered_at DATETIME(6) NULL,
  pq_is_hidden TINYINT(1) NOT NULL DEFAULT 0,
  pq_created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (pq_id),
  KEY pq_prod_idx (pq_prod_id, pq_is_hidden, pq_id),
  KEY pq_user_idx (pq_user_id),
  CONSTRAINT fk_pq_prod FOREIGN KEY (pq_prod_id) REFERENCES products(prod_id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_pq_user FOREIGN KEY (pq_user_id) REFERENCES users(user_id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

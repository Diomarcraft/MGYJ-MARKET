-- ============================================================
-- 09: Stock por producto, calificaciones de vendedor por pedido
--     y reclamos de compradores.
--
-- Ejecutar DESPUÉS de 08_settings_webhooks_delivery.sql. NO borra
-- ninguna tabla ni columna: solo agrega (y corrige el stock de los
-- productos que ya existían, ver punto 1).
-- ============================================================
USE mgyj_market_db;

-- ------------------------------------------------------------
-- 1) Stock. products.prod_stock ya existía (01_schema_original) pero
--    siempre quedaba en 0. Los productos publicados antes de este
--    cambio quedan con 1 unidad disponible para que no aparezcan como
--    agotados; cada vendedor puede ajustar la cantidad al editarlos.
-- ------------------------------------------------------------
UPDATE products SET prod_stock = 1
WHERE prod_stock = 0 AND prod_deleted_at IS NULL;

-- Una orden RESERVA las unidades al crearse (antes de ir a Wompi):
-- así dos compradores no pueden pagar la misma última unidad.
--   ord_stock_reserved = 1 → las unidades están descontadas del stock
--   si el pago es rechazado/anulado o la orden vence sin pagarse, se
--   devuelven y queda en 0.
ALTER TABLE orders
  ADD COLUMN ord_stock_reserved TINYINT NOT NULL DEFAULT 0 AFTER ord_amount_in_cents,
  ADD KEY ord_status_created_idx (ord_status, ord_created_at);

-- ------------------------------------------------------------
-- 2) Calificación del comprador al vendedor, por pedido.
--    (La tabla seller_ratings original apunta a `purchases`, que ya no
--    se usa para las compras nuevas; se conserva para datos viejos.)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS order_seller_ratings (
  osr_id          BIGINT      NOT NULL AUTO_INCREMENT,
  osr_order_id    BIGINT      NOT NULL,
  osr_seller_id   BIGINT      NOT NULL,
  osr_buyer_id    BIGINT      NOT NULL,
  osr_score       TINYINT     NOT NULL,
  osr_comment     VARCHAR(500) NULL,
  osr_created_at  DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (osr_id),
  UNIQUE KEY osr_order_seller_UNIQUE (osr_order_id, osr_seller_id), -- una calificación por vendedor y pedido
  KEY osr_seller_idx (osr_seller_id),
  CONSTRAINT fk_osr_order  FOREIGN KEY (osr_order_id)  REFERENCES orders (ord_id),
  CONSTRAINT fk_osr_seller FOREIGN KEY (osr_seller_id) REFERENCES users (user_id),
  CONSTRAINT fk_osr_buyer  FOREIGN KEY (osr_buyer_id)  REFERENCES users (user_id),
  CHECK (osr_score BETWEEN 1 AND 5)
) ENGINE=InnoDB;

-- ------------------------------------------------------------
-- 3) Reclamos. Mientras un pedido tenga un reclamo ABIERTO, el dinero
--    de sus ventas NO se libera al vendedor (ni por entrega ni por
--    tiempo). El administrador lo resuelve:
--      RESOLVED_SELLER → se libera el dinero al vendedor
--      RESOLVED_REFUND → se reversa la venta (sale de la billetera del
--                        vendedor) y se le devuelve el dinero al comprador
--      CANCELLED       → el comprador retira el reclamo
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS order_claims (
  clm_id              BIGINT       NOT NULL AUTO_INCREMENT,
  clm_order_id        BIGINT       NOT NULL,
  clm_buyer_id        BIGINT       NOT NULL,
  clm_reason          VARCHAR(30)  NOT NULL, -- NOT_RECEIVED | NOT_AS_DESCRIBED | DAMAGED | OTHER
  clm_description     VARCHAR(1000) NOT NULL,
  clm_status          VARCHAR(20)  NOT NULL DEFAULT 'OPEN',
  clm_resolution_note VARCHAR(500) NULL,
  clm_refund_reference VARCHAR(100) NULL, -- comprobante de la devolución al comprador
  clm_resolved_by     BIGINT       NULL,
  clm_created_at      DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  clm_resolved_at     DATETIME(6)  NULL,
  PRIMARY KEY (clm_id),
  KEY clm_order_idx (clm_order_id, clm_status),
  KEY clm_status_idx (clm_status, clm_created_at),
  CONSTRAINT fk_clm_order    FOREIGN KEY (clm_order_id)    REFERENCES orders (ord_id),
  CONSTRAINT fk_clm_buyer    FOREIGN KEY (clm_buyer_id)    REFERENCES users (user_id),
  CONSTRAINT fk_clm_resolver FOREIGN KEY (clm_resolved_by) REFERENCES users (user_id)
) ENGINE=InnoDB;

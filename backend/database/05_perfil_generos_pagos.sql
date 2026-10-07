-- ============================================================
-- 05: género "Otro" con texto libre + tablas de pedidos/pagos
-- Ejecutar DESPUÉS de 01_schema_original.sql y 02_extend_schema.sql.
-- ============================================================
USE mgyj_market_db;

-- ---------------------------------------------------------
-- Género "Otro" (con campo de texto libre en el perfil/registro)
-- ---------------------------------------------------------
INSERT IGNORE INTO genders (gend_code, gend_name, gend_description)
VALUES ('OTHER', 'Other', 'Otro');

ALTER TABLE users
  ADD COLUMN user_gender_other VARCHAR(50) NULL AFTER user_gend_id;

-- ---------------------------------------------------------
-- Pedidos y pago (pasarela real Wompi: PSE, tarjetas, Nequi,
-- Bancolombia). Un pedido siempre incluye el envío, incluso
-- cuando el resto del pago es contraentrega.
-- ---------------------------------------------------------
CREATE TABLE IF NOT EXISTS orders (
  ord_id               BIGINT       NOT NULL AUTO_INCREMENT,
  ord_buyer_id         BIGINT       NOT NULL,
  ord_status           VARCHAR(20)  NOT NULL DEFAULT 'PENDING',
  -- PENDING | PAID | COD_PENDING | DECLINED | CANCELLED
  ord_subtotal         BIGINT       NOT NULL,
  ord_shipping         BIGINT       NOT NULL DEFAULT 0,
  ord_total            BIGINT       NOT NULL,
  ord_payment_method   VARCHAR(20)  NOT NULL,
  ord_address          VARCHAR(255) NOT NULL,
  ord_city             VARCHAR(100) NOT NULL,
  ord_wompi_reference  VARCHAR(64)  NULL,
  ord_wompi_transaction_id VARCHAR(64) NULL,
  ord_created_at       DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  ord_updated_at       DATETIME(6)  NULL ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (ord_id),
  UNIQUE KEY ord_wompi_reference_UNIQUE (ord_wompi_reference),
  KEY fk_orders_buyer_idx (ord_buyer_id),
  CONSTRAINT fk_orders_buyer FOREIGN KEY (ord_buyer_id) REFERENCES users (user_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS order_items (
  oit_id          BIGINT NOT NULL AUTO_INCREMENT,
  oit_order_id    BIGINT NOT NULL,
  oit_product_id  BIGINT NOT NULL,
  oit_seller_id   BIGINT NULL,
  oit_quantity    INT    NOT NULL,
  oit_unit_price  BIGINT NOT NULL,
  PRIMARY KEY (oit_id),
  KEY fk_order_items_order_idx (oit_order_id),
  CONSTRAINT fk_order_items_order FOREIGN KEY (oit_order_id) REFERENCES orders (ord_id) ON DELETE CASCADE,
  CONSTRAINT fk_order_items_product FOREIGN KEY (oit_product_id) REFERENCES products (prod_id)
) ENGINE=InnoDB;

-- ---------------------------------------------------------
-- Dato puntual: tu cuenta de administrador (creada antes de que
-- el registro pidiera número de documento) no tiene cédula.
-- Verifica que el correo de abajo sea el tuyo antes de ejecutar;
-- solo actualiza si el campo está vacío, así que es seguro
-- correrlo más de una vez.
-- ---------------------------------------------------------
UPDATE users SET user_document_number = '1127359431'
WHERE user_email = 'gabrielvivas1001@gmail.com' AND user_document_number IS NULL;

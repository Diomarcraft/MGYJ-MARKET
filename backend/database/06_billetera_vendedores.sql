-- ============================================================
-- 06: billetera de vendedores — cuentas de cobro y retiros
-- Ejecutar DESPUÉS de 05_perfil_generos_pagos.sql (necesita la
-- tabla order_items que esa migración crea).
-- ============================================================
USE mgyj_market_db;

-- Dónde le depositamos al vendedor cuando retira: una cuenta
-- bancaria o una billetera digital (Nequi/Daviplata). Un registro
-- por usuario; si lo cambia, se sobrescribe (UPSERT).
CREATE TABLE IF NOT EXISTS payout_accounts (
  poac_id              BIGINT       NOT NULL AUTO_INCREMENT,
  poac_user_id         BIGINT       NOT NULL,
  poac_type            VARCHAR(20)  NOT NULL, -- BANK | NEQUI | DAVIPLATA
  poac_bank_name       VARCHAR(100) NULL,
  poac_account_type    VARCHAR(20)  NULL,     -- AHORROS | CORRIENTE (solo BANK)
  poac_account_number  VARCHAR(40)  NULL,
  poac_phone           VARCHAR(20)  NULL,     -- solo NEQUI | DAVIPLATA
  poac_holder_name     VARCHAR(150) NOT NULL,
  poac_holder_document VARCHAR(30)  NOT NULL,
  poac_created_at      DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  poac_updated_at      DATETIME(6)  NULL ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (poac_id),
  UNIQUE KEY poac_user_UNIQUE (poac_user_id),
  CONSTRAINT fk_payout_user FOREIGN KEY (poac_user_id) REFERENCES users (user_id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- Cada solicitud de retiro de un vendedor. wdrl_net_amount es lo que
-- de verdad recibe, después de descontar el 5% de comisión de la
-- plataforma (wdrl_commission).
CREATE TABLE IF NOT EXISTS withdrawals (
  wdrl_id              BIGINT       NOT NULL AUTO_INCREMENT,
  wdrl_seller_id       BIGINT       NOT NULL,
  wdrl_gross_amount    BIGINT       NOT NULL,
  wdrl_commission      BIGINT       NOT NULL,
  wdrl_net_amount      BIGINT       NOT NULL,
  wdrl_status          VARCHAR(20)  NOT NULL DEFAULT 'PENDING', -- PENDING | PAID | REJECTED
  wdrl_payout_snapshot JSON         NULL, -- copia de la cuenta destino al momento del retiro
  wdrl_requested_at    DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  wdrl_processed_at    DATETIME(6)  NULL,
  PRIMARY KEY (wdrl_id),
  KEY fk_withdrawals_seller_idx (wdrl_seller_id),
  CONSTRAINT fk_withdrawals_seller FOREIGN KEY (wdrl_seller_id) REFERENCES users (user_id)
) ENGINE=InnoDB;

-- Marca qué línea de pedido ya quedó cubierta por un retiro, para no
-- pagarla dos veces. NULL = todavía disponible para retirar.
ALTER TABLE order_items
  ADD COLUMN oit_withdrawal_id BIGINT NULL AFTER oit_unit_price,
  ADD CONSTRAINT fk_order_items_withdrawal FOREIGN KEY (oit_withdrawal_id) REFERENCES withdrawals (wdrl_id);

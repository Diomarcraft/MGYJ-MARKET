-- ============================================================
-- 07: Billetera de vendedores con libro contable (ledger),
--     pagos de Wompi, comisión por venta y retiros trazables.
--
-- Ejecutar DESPUÉS de 05_perfil_generos_pagos.sql y
-- 06_billetera_vendedores.sql. NO borra ninguna tabla ni columna:
-- solo agrega tablas nuevas y columnas nuevas.
--
-- Separación de conceptos (cada uno vive en su propia tabla):
--   payments            → el pago del comprador, tal como lo reporta Wompi.
--   seller_sales        → la venta liquidada por cada línea de pedido:
--                         bruto, % comisión, comisión MGYJ y neto vendedor.
--   seller_wallets      → saldos CONTABLES del vendedor dentro de MGYJ
--                         (no es una cuenta bancaria; es un resumen).
--   wallet_transactions → libro contable inmutable: cada movimiento
--                         de dinero del vendedor, con saldo resultante.
--   withdrawals         → la solicitud de retiro/desembolso y su estado
--                         frente al proveedor (simulado o Wompi Payouts).
--   payout_accounts     → a dónde se desembolsa (número cifrado).
-- ============================================================
USE mgyj_market_db;

-- ------------------------------------------------------------
-- 1) Pagos (uno por transacción de Wompi)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS payments (
  pay_id                    BIGINT       NOT NULL AUTO_INCREMENT,
  pay_order_id              BIGINT       NOT NULL,
  pay_buyer_id              BIGINT       NOT NULL,
  pay_provider              VARCHAR(20)  NOT NULL DEFAULT 'WOMPI',
  pay_environment           VARCHAR(12)  NOT NULL,            -- sandbox | production
  pay_wompi_transaction_id  VARCHAR(64)  NOT NULL,
  pay_reference             VARCHAR(64)  NOT NULL,
  pay_amount_in_cents       BIGINT       NOT NULL,             -- lo que Wompi reporta
  pay_expected_amount_in_cents BIGINT    NOT NULL,             -- lo que MGYJ calculó al crear la orden
  pay_currency              VARCHAR(3)   NOT NULL DEFAULT 'COP',
  pay_status                VARCHAR(20)  NOT NULL,             -- PENDING | APPROVED | DECLINED | VOIDED | ERROR
  pay_status_message        VARCHAR(255) NULL,
  pay_method_type           VARCHAR(40)  NULL,                 -- CARD | NEQUI | PSE | BANCOLOMBIA_TRANSFER ...
  pay_amount_mismatch       TINYINT      NOT NULL DEFAULT 0,   -- 1 = el monto no coincide: NO se acredita nada
  pay_last_source           VARCHAR(20)  NOT NULL,             -- WEBHOOK | API_CHECK
  pay_finalized_at          DATETIME(6)  NULL,
  pay_created_at            DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  pay_updated_at            DATETIME(6)  NULL ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (pay_id),
  UNIQUE KEY pay_wompi_transaction_UNIQUE (pay_wompi_transaction_id),
  KEY fk_payments_order_idx (pay_order_id),
  KEY fk_payments_buyer_idx (pay_buyer_id),
  CONSTRAINT fk_payments_order FOREIGN KEY (pay_order_id) REFERENCES orders (ord_id),
  CONSTRAINT fk_payments_buyer FOREIGN KEY (pay_buyer_id) REFERENCES users (user_id)
) ENGINE=InnoDB;

-- Monto que se le debe cobrar a Wompi por esta orden (en centavos).
-- Se usa para comparar contra lo que Wompi dice que cobró.
ALTER TABLE orders
  ADD COLUMN ord_amount_in_cents BIGINT NULL AFTER ord_total,
  ADD COLUMN ord_paid_at DATETIME(6) NULL AFTER ord_wompi_transaction_id;

-- ------------------------------------------------------------
-- 2) Billetera (saldos contables, uno por vendedor)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS seller_wallets (
  wal_id                 BIGINT      NOT NULL AUTO_INCREMENT,
  wal_user_id            BIGINT      NOT NULL,
  wal_currency           VARCHAR(3)  NOT NULL DEFAULT 'COP',
  wal_available_balance  BIGINT      NOT NULL DEFAULT 0, -- se puede retirar ya
  wal_pending_balance    BIGINT      NOT NULL DEFAULT 0, -- ventas en periodo de retención
  wal_processing_balance BIGINT      NOT NULL DEFAULT 0, -- reservado por retiros en curso
  wal_withdrawn_total    BIGINT      NOT NULL DEFAULT 0, -- desembolsado con éxito
  wal_sales_gross_total  BIGINT      NOT NULL DEFAULT 0, -- ventas brutas acumuladas
  wal_commission_total   BIGINT      NOT NULL DEFAULT 0, -- comisiones MGYJ acumuladas
  wal_net_total          BIGINT      NOT NULL DEFAULT 0, -- neto acumulado para el vendedor
  wal_created_at         DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  wal_updated_at         DATETIME(6) NULL ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (wal_id),
  UNIQUE KEY wal_user_UNIQUE (wal_user_id),
  CONSTRAINT fk_wallet_user FOREIGN KEY (wal_user_id) REFERENCES users (user_id)
) ENGINE=InnoDB;

-- ------------------------------------------------------------
-- 3) Ventas liquidadas (registro de comisión por línea de pedido)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS seller_sales (
  sale_id                 BIGINT        NOT NULL AUTO_INCREMENT,
  sale_order_id           BIGINT        NOT NULL,
  sale_order_item_id      BIGINT        NOT NULL,
  sale_payment_id         BIGINT        NOT NULL,
  sale_wompi_transaction_id VARCHAR(64) NOT NULL,
  sale_buyer_id           BIGINT        NOT NULL,
  sale_seller_id          BIGINT        NOT NULL,
  sale_gross_amount       BIGINT        NOT NULL, -- cantidad × precio unitario (COP)
  sale_commission_rate    DECIMAL(6,4)  NOT NULL, -- 0.0500 = 5%
  sale_commission_amount  BIGINT        NOT NULL, -- comisión de MGYJ MARKET
  sale_net_amount         BIGINT        NOT NULL, -- lo que le corresponde al vendedor
  sale_payment_status     VARCHAR(20)   NOT NULL, -- APPROVED (o VOIDED si se reversó)
  sale_status             VARCHAR(20)   NOT NULL, -- PENDING_RELEASE | AVAILABLE | REVERSED
  sale_available_at       DATETIME(6)   NOT NULL, -- cuándo pasa de pendiente a disponible
  sale_created_at         DATETIME(6)   NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  sale_updated_at         DATETIME(6)   NULL ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (sale_id),
  UNIQUE KEY sale_order_item_UNIQUE (sale_order_item_id), -- una línea de pedido se liquida UNA sola vez
  KEY fk_sales_order_idx (sale_order_id),
  KEY fk_sales_payment_idx (sale_payment_id),
  KEY fk_sales_seller_idx (sale_seller_id, sale_status),
  KEY fk_sales_buyer_idx (sale_buyer_id),
  CONSTRAINT fk_sales_order   FOREIGN KEY (sale_order_id)      REFERENCES orders (ord_id),
  CONSTRAINT fk_sales_item    FOREIGN KEY (sale_order_item_id) REFERENCES order_items (oit_id),
  CONSTRAINT fk_sales_payment FOREIGN KEY (sale_payment_id)    REFERENCES payments (pay_id),
  CONSTRAINT fk_sales_buyer   FOREIGN KEY (sale_buyer_id)      REFERENCES users (user_id),
  CONSTRAINT fk_sales_seller  FOREIGN KEY (sale_seller_id)     REFERENCES users (user_id),
  CHECK (sale_gross_amount = sale_commission_amount + sale_net_amount)
) ENGINE=InnoDB;

-- ------------------------------------------------------------
-- 4) Retiros: columnas para trazabilidad con el proveedor
--    (las columnas originales de 06 se conservan; para retiros
--     nuevos gross = net y commission = 0, porque la comisión ya
--     se cobró en cada venta)
-- ------------------------------------------------------------
ALTER TABLE withdrawals
  ADD COLUMN wdrl_mode                    VARCHAR(20)  NOT NULL DEFAULT 'LEGACY' AFTER wdrl_status,
  -- LEGACY (creado con la versión 06) | SIMULATED (modo prueba) | WOMPI_PAYOUTS
  ADD COLUMN wdrl_reference               VARCHAR(64)  NULL AFTER wdrl_mode,
  ADD COLUMN wdrl_provider_payout_id      VARCHAR(64)  NULL AFTER wdrl_reference,
  ADD COLUMN wdrl_provider_transaction_id VARCHAR(64)  NULL AFTER wdrl_provider_payout_id,
  ADD COLUMN wdrl_provider_status         VARCHAR(30)  NULL AFTER wdrl_provider_transaction_id,
  ADD COLUMN wdrl_failure_reason          VARCHAR(255) NULL AFTER wdrl_provider_status,
  ADD COLUMN wdrl_updated_at              DATETIME(6)  NULL ON UPDATE CURRENT_TIMESTAMP(6) AFTER wdrl_processed_at,
  ADD UNIQUE KEY wdrl_reference_UNIQUE (wdrl_reference);
-- wdrl_status ahora puede ser: PENDING | PROCESSING | PAID | FAILED | REJECTED

-- ------------------------------------------------------------
-- 5) Libro contable de la billetera (inmutable: solo INSERT)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS wallet_transactions (
  wtx_id                BIGINT       NOT NULL AUTO_INCREMENT,
  wtx_wallet_id         BIGINT       NOT NULL,
  wtx_type              VARCHAR(30)  NOT NULL,
  -- SALE_CREDIT          venta neta acreditada (a disponible o a pendiente)
  -- SALE_RELEASE         venta pasa de pendiente a disponible
  -- SALE_REVERSAL        se anula una venta (pago reversado)
  -- WITHDRAWAL_HOLD      se reserva saldo para un retiro
  -- WITHDRAWAL_PAID      el retiro se desembolsó
  -- WITHDRAWAL_RELEASE   el retiro falló: el saldo vuelve a disponible
  wtx_bucket            VARCHAR(20)  NOT NULL, -- AVAILABLE | PENDING | PROCESSING (saldo afectado)
  wtx_amount            BIGINT       NOT NULL, -- con signo: + entra / − sale del bucket
  wtx_available_after   BIGINT       NOT NULL,
  wtx_pending_after     BIGINT       NOT NULL,
  wtx_processing_after  BIGINT       NOT NULL,
  wtx_sale_id           BIGINT       NULL,
  wtx_withdrawal_id     BIGINT       NULL,
  wtx_idempotency_key   VARCHAR(100) NOT NULL, -- ej. SALE_CREDIT:123 — impide duplicados
  wtx_description       VARCHAR(255) NOT NULL,
  wtx_created_at        DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (wtx_id),
  UNIQUE KEY wtx_idempotency_UNIQUE (wtx_idempotency_key),
  KEY fk_wtx_wallet_idx (wtx_wallet_id, wtx_created_at),
  CONSTRAINT fk_wtx_wallet     FOREIGN KEY (wtx_wallet_id)     REFERENCES seller_wallets (wal_id),
  CONSTRAINT fk_wtx_sale       FOREIGN KEY (wtx_sale_id)       REFERENCES seller_sales (sale_id),
  CONSTRAINT fk_wtx_withdrawal FOREIGN KEY (wtx_withdrawal_id) REFERENCES withdrawals (wdrl_id)
) ENGINE=InnoDB;

-- ------------------------------------------------------------
-- 6) Cuenta de desembolso: el número (cuenta o celular) se guarda
--    CIFRADO (AES-256-GCM, llave en PAYOUT_ENCRYPTION_KEY del .env)
--    y solo se muestran los últimos 4 dígitos. Las columnas viejas en
--    texto plano se conservan pero el backend las deja en NULL al
--    guardar; ejecuta `npm run wallet:encrypt-accounts` una vez para
--    cifrar las que ya existían.
-- ------------------------------------------------------------
ALTER TABLE payout_accounts
  ADD COLUMN poac_number_encrypted VARCHAR(255) NULL AFTER poac_phone,
  ADD COLUMN poac_number_last4     VARCHAR(4)   NULL AFTER poac_number_encrypted,
  ADD COLUMN poac_holder_doc_type  VARCHAR(5)   NOT NULL DEFAULT 'CC' AFTER poac_holder_name,
  ADD COLUMN poac_provider_bank_id VARCHAR(64)  NULL AFTER poac_bank_name;
  -- poac_provider_bank_id = bankId de Wompi Payouts (GET /banks)

-- ------------------------------------------------------------
-- 7) Vista de apoyo para el administrador: comisiones de MGYJ
-- ------------------------------------------------------------
CREATE OR REPLACE VIEW v_platform_commissions AS
SELECT
  DATE(s.sale_created_at)        AS sale_date,
  COUNT(*)                       AS sales_count,
  SUM(s.sale_gross_amount)       AS gross_total,
  SUM(s.sale_commission_amount)  AS commission_total,
  SUM(s.sale_net_amount)         AS sellers_net_total
FROM seller_sales s
WHERE s.sale_status <> 'REVERSED'
GROUP BY DATE(s.sale_created_at);

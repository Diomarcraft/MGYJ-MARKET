-- ============================================================
-- 08: Comisión editable por el administrador, bitácora de
--     webhooks de Wompi y confirmación de entrega.
--
-- Ejecutar DESPUÉS de 07_wallet_ledger_wompi.sql. NO borra ninguna
-- tabla ni columna: solo agrega.
-- ============================================================
USE mgyj_market_db;

-- ------------------------------------------------------------
-- 1) Ajustes de la plataforma (solo INSERT: cada cambio es una fila
--    nueva, así queda el historial de quién cambió qué y cuándo).
--    El valor vigente de una llave es su fila más reciente.
--    commission_bps = comisión en puntos básicos (500 = 5%). Si no hay
--    ninguna fila, el backend usa PLATFORM_COMMISSION_BPS del .env.
--    El % de cada venta queda congelado en seller_sales.sale_commission_rate:
--    cambiar la comisión NO altera ventas ya liquidadas.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS platform_settings (
  pset_id          BIGINT       NOT NULL AUTO_INCREMENT,
  pset_key         VARCHAR(50)  NOT NULL,
  pset_value       VARCHAR(255) NOT NULL,
  pset_changed_by  BIGINT       NULL,
  pset_created_at  DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (pset_id),
  KEY pset_key_idx (pset_key, pset_id),
  CONSTRAINT fk_pset_user FOREIGN KEY (pset_changed_by) REFERENCES users (user_id)
) ENGINE=InnoDB;

-- ------------------------------------------------------------
-- 2) Bitácora de eventos (webhooks) de Wompi con firma válida.
--    wev_dedupe_key = proveedor + checksum del evento: si Wompi
--    reintenta el mismo evento, no se crea otra fila (sube wev_attempts).
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS webhook_events (
  wev_id            BIGINT       NOT NULL AUTO_INCREMENT,
  wev_provider      VARCHAR(20)  NOT NULL, -- WOMPI_PAYMENTS | WOMPI_PAYOUTS
  wev_event         VARCHAR(40)  NOT NULL, -- transaction.updated | payout.updated ...
  wev_dedupe_key    VARCHAR(100) NOT NULL,
  wev_object_id     VARCHAR(64)  NULL,     -- id de la transacción / lote en Wompi
  wev_object_status VARCHAR(30)  NULL,     -- estado que reporta el evento
  wev_status        VARCHAR(12)  NOT NULL DEFAULT 'RECEIVED', -- RECEIVED | PROCESSED | IGNORED | FAILED
  wev_attempts      INT          NOT NULL DEFAULT 1,
  wev_error         VARCHAR(255) NULL,
  wev_payload       JSON         NULL,     -- sin datos bancarios del beneficiario
  wev_received_at   DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  wev_processed_at  DATETIME(6)  NULL,
  PRIMARY KEY (wev_id),
  UNIQUE KEY wev_dedupe_UNIQUE (wev_dedupe_key),
  KEY wev_object_idx (wev_object_id),
  KEY wev_received_idx (wev_received_at)
) ENGINE=InnoDB;

-- ------------------------------------------------------------
-- 3) Confirmación de entrega: al confirmarse, las ventas del pedido
--    pasan de saldo "pendiente" a "disponible".
-- ------------------------------------------------------------
ALTER TABLE orders
  ADD COLUMN ord_delivered_at DATETIME(6) NULL AFTER ord_paid_at,
  ADD COLUMN ord_delivered_by BIGINT      NULL AFTER ord_delivered_at;

-- Para encontrar el retiro a partir del id de lote que envía Wompi Payouts.
ALTER TABLE withdrawals
  ADD KEY wdrl_provider_payout_idx (wdrl_provider_payout_id);

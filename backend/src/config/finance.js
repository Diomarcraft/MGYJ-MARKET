// Reglas financieras de MGYJ MARKET. Todo se calcula aquí, en el
// backend: el frontend NUNCA envía montos de comisión ni saldos.

function intFromEnv(name, fallback) {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : fallback;
}

// Comisión en "puntos básicos" (1 pb = 0,01%) para hacer la cuenta con
// enteros y no con decimales flotantes. 500 pb = 5%.
const COMMISSION_BASIS_POINTS = intFromEnv("PLATFORM_COMMISSION_BPS", 500);
const COMMISSION_RATE = COMMISSION_BASIS_POINTS / 10000; // 0.05

// Días que una venta queda "pendiente" antes de poder retirarse
// (colchón para contracargos/devoluciones). 0 = disponible de inmediato.
const HOLD_DAYS = intFromEnv("WALLET_HOLD_DAYS", 0);

// Cuándo pasa una venta de "pendiente" a "disponible":
// delivery → cuando se confirma la entrega del pedido (el comprador o
//            un admin); si nadie confirma, se libera sola a los
//            WALLET_AUTO_RELEASE_DAYS días.
// time     → solo por tiempo (WALLET_HOLD_DAYS), como en la versión anterior.
const RELEASE_MODE = process.env.WALLET_RELEASE_MODE === "time" ? "time" : "delivery";
const AUTO_RELEASE_DAYS = intFromEnv("WALLET_AUTO_RELEASE_DAYS", 7);

// A qué saldo entra una venta recién pagada y por cuántos días.
function saleHold() {
  if (RELEASE_MODE === "delivery") return { bucket: "PENDING", days: AUTO_RELEASE_DAYS };
  return { bucket: HOLD_DAYS > 0 ? "PENDING" : "AVAILABLE", days: HOLD_DAYS };
}

// Reglas de retiro (las de la versión anterior se conservan).
const WITHDRAWAL_COOLDOWN_DAYS = intFromEnv("WITHDRAWAL_COOLDOWN_DAYS", 3);
const WITHDRAWAL_MIN_COP = intFromEnv("WITHDRAWAL_MIN_COP", 10000);

// simulated → modo prueba: el retiro se marca pagado sin mover dinero real.
// manual    → un administrador hace la transferencia y la marca pagada/fallida.
// wompi     → API oficial de Wompi "Pagos a terceros" (sandbox o producción).
const PAYOUT_MODE = ["simulated", "manual", "wompi"].includes(process.env.PAYOUT_MODE)
  ? process.env.PAYOUT_MODE
  : "simulated";

// Venta bruta (COP enteros) → { commission, net }. Redondeo al peso más
// cercano; el neto siempre es bruto − comisión, así cuadra exacto.
// `bps` es la comisión vigente (settings.service); por defecto la del .env.
function splitSale(grossCop, bps = COMMISSION_BASIS_POINTS) {
  const gross = Math.round(Number(grossCop));
  if (!Number.isSafeInteger(gross) || gross < 0) throw new Error(`Monto bruto inválido: ${grossCop}`);
  if (!Number.isInteger(bps) || bps < 0 || bps > 10000) throw new Error(`Comisión inválida: ${bps}`);
  const commission = Math.round((gross * bps) / 10000);
  return { gross, commission, net: gross - commission, rate: bps / 10000 };
}

module.exports = {
  COMMISSION_BASIS_POINTS,
  COMMISSION_RATE,
  HOLD_DAYS,
  RELEASE_MODE,
  AUTO_RELEASE_DAYS,
  saleHold,
  WITHDRAWAL_COOLDOWN_DAYS,
  WITHDRAWAL_MIN_COP,
  PAYOUT_MODE,
  splitSale,
};

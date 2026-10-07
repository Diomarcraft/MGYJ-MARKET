// Pruebas de la lógica pura (no necesitan MySQL):  npm test
const test = require("node:test");
const assert = require("node:assert");
const crypto = require("crypto");

process.env.PAYOUT_ENCRYPTION_KEY = crypto.randomBytes(32).toString("hex");
process.env.WOMPI_EVENTS_SECRET = "test_events_ABC";

const finance = require("../src/config/finance");
const wompi = require("../src/config/wompi");
const secureField = require("../src/utils/secureField");
const specs = require("../src/utils/specifications");
const providers = require("../src/services/payoutProviders");
const { applyMovement } = require("../src/services/ledger.service");
const settings = require("../src/services/settings.service");
const webhookEvents = require("../src/services/webhookEvents.service");

test("comisión 5%: $100.000 → $5.000 comisión y $95.000 para el vendedor", () => {
  assert.deepStrictEqual(finance.splitSale(100000), { gross: 100000, commission: 5000, net: 95000, rate: 0.05 });
});

test("bruto = comisión + neto siempre cuadra (redondeo al peso)", () => {
  for (const gross of [1, 19, 3000000, 12345, 99999, 1234567]) {
    const r = finance.splitSale(gross);
    assert.strictEqual(r.commission + r.net, gross);
  }
  assert.strictEqual(finance.splitSale(12345).commission, 617); // 617,25 → 617
});

test("firma de eventos Wompi (ejemplo de la documentación)", () => {
  const body = {
    event: "transaction.updated",
    data: { transaction: { id: "1234-1610641025-49201", amount_in_cents: 4490000, status: "APPROVED" } },
    signature: { properties: ["transaction.id", "transaction.status", "transaction.amount_in_cents"] },
    timestamp: 1530291411,
  };
  const secret = "prod_events_OcHnIzeBl5socpwByQ4hA52Em3USQ93Z";
  body.signature.checksum = crypto
    .createHash("sha256")
    .update("1234-1610641025-49201APPROVED44900001530291411" + secret)
    .digest("hex")
    .toUpperCase();
  assert.ok(wompi.verifyEventChecksum(body, secret));
  assert.ok(wompi.verifyEventChecksum(body, secret, body.signature.checksum));
  // Alterar el estado o el monto invalida la firma.
  const forged = JSON.parse(JSON.stringify(body));
  forged.data.transaction.amount_in_cents = 1;
  assert.ok(!wompi.verifyEventChecksum(forged, secret));
  assert.ok(!wompi.verifyEventChecksum(body, "otro_secreto"));
  assert.ok(!wompi.verifyEventChecksum(body, ""));
});

test("firma de integridad del checkout", () => {
  const sig = wompi.buildIntegritySignature({ reference: "R1", amountInCents: 100000, currency: "COP" });
  assert.match(sig, /^[0-9a-f]{64}$/);
});

test("cifrado de la cuenta de retiro (AES-256-GCM)", () => {
  const enc = secureField.encrypt("3991111111");
  assert.ok(!enc.includes("3991111111"));
  assert.strictEqual(secureField.decrypt(enc), "3991111111");
  assert.strictEqual(secureField.last4("3991111111"), "1111");
  const tampered = enc.slice(0, -4) + "AAAA";
  assert.throws(() => secureField.decrypt(tampered));
});

test("especificaciones: acepta de 1 a 10, todas se conservan", () => {
  const ten = Array.from({ length: 10 }, (_, i) => ({ label: `Campo ${i + 1}`, value: `Valor ${i + 1}` }));
  assert.strictEqual(specs.sanitizeSpecifications(ten).length, 10);
  assert.strictEqual(specs.sanitizeSpecifications(ten.slice(0, 5)).length, 5);
  assert.strictEqual(specs.sanitizeSpecifications(ten.slice(0, 1)).length, 1);
  assert.deepStrictEqual(specs.sanitizeSpecifications([]), []);
  assert.deepStrictEqual(specs.sanitizeSpecifications([{ label: " ", value: "" }]), []);
});

test("especificaciones: 11 o filas incompletas son error (no se descartan en silencio)", () => {
  const eleven = Array.from({ length: 11 }, (_, i) => ({ label: `C${i}`, value: `V${i}` }));
  assert.throws(() => specs.sanitizeSpecifications(eleven), /máximo 10/);
  assert.throws(() => specs.sanitizeSpecifications([{ label: "128GB SSD", value: "" }]), /incompleta/);
});

test("especificaciones: lectura desde MySQL (texto o array) sin inventar datos", () => {
  const stored = JSON.stringify([{ label: "RAM", value: "16 GB" }, { label: "", value: "" }, { label: "Color", value: "Negro" }]);
  assert.deepStrictEqual(specs.parseStoredSpecifications(stored), [{ label: "RAM", value: "16 GB" }, { label: "Color", value: "Negro" }]);
  assert.deepStrictEqual(specs.parseStoredSpecifications([{ label: "Marca", value: "Lenovo" }]), [{ label: "Marca", value: "Lenovo" }]);
  assert.deepStrictEqual(specs.parseStoredSpecifications(null), []);
  assert.deepStrictEqual(specs.parseStoredSpecifications("{roto"), []);
});

test("retiro simulado: aprobado y fallido", async () => {
  const w = { wdrl_reference: "MGYJWD-1-1-abc", wdrl_net_amount: 95000 };
  assert.strictEqual((await providers.SimulatedProvider.dispatch(w, {}, {})).state, "PAID");
  assert.strictEqual((await providers.SimulatedProvider.dispatch(w, {}, { simulateResult: "FAILED" })).state, "FAILED");
});

test("estados de Wompi Payouts → estados internos", () => {
  assert.strictEqual(providers.mapTransactionStatus("APPROVED"), "PAID");
  assert.strictEqual(providers.mapTransactionStatus("FAILED"), "FAILED");
  assert.strictEqual(providers.mapTransactionStatus("CANCELLED"), "FAILED");
  assert.strictEqual(providers.mapTransactionStatus("PENDING"), "PROCESSING");
});

test("comisión configurable: el % del admin se aplica y cuadra", () => {
  assert.deepStrictEqual(finance.splitSale(200000, 500), { gross: 200000, commission: 10000, net: 190000, rate: 0.05 });
  assert.deepStrictEqual(finance.splitSale(200000, 750), { gross: 200000, commission: 15000, net: 185000, rate: 0.075 });
  assert.strictEqual(finance.splitSale(200000, 0).net, 200000);
  assert.throws(() => finance.splitSale(200000, 10001));
  assert.throws(() => finance.splitSale(200000, 5.5));
});

test("comisión del admin: porcentaje → puntos básicos, con límites", () => {
  assert.strictEqual(settings.percentToBps(5), 500);
  assert.strictEqual(settings.percentToBps("7.5"), 750);
  assert.strictEqual(settings.percentToBps(0), 0);
  for (const bad of [-1, 31, "abc", "", null, 5.123]) {
    assert.throws(() => settings.percentToBps(bad), settings.SettingsError);
  }
});

test("venta nueva: entra a pendiente hasta confirmar la entrega (modo por defecto)", () => {
  assert.strictEqual(finance.RELEASE_MODE, "delivery");
  assert.deepStrictEqual(finance.saleHold(), { bucket: "PENDING", days: finance.AUTO_RELEASE_DAYS });
});

test("eventos de Wompi Payouts: estado del lote, motivo de fallo y respuesta de consulta", () => {
  assert.strictEqual(providers.mapPayoutStatus("TOTAL_PAYMENT"), "PAID");
  assert.strictEqual(providers.mapPayoutStatus("REJECTED"), "FAILED");
  assert.strictEqual(providers.mapPayoutStatus("NOT_APPROVED"), "FAILED");
  assert.strictEqual(providers.mapPayoutStatus("PENDING_APPROVAL"), "PROCESSING");
  assert.strictEqual(providers.failureText({ code: "C01", message: "La cuenta no existe" }), "C01: La cuenta no existe");
  assert.strictEqual(providers.failureText("texto"), "texto");
  assert.strictEqual(providers.failureText(null), null);
  assert.strictEqual(providers.extractList({ data: [{ status: "APPROVED" }] }).length, 1);
  assert.strictEqual(providers.extractList({ data: { records: [{ status: "FAILED" }] } })[0].status, "FAILED");
  assert.deepStrictEqual(providers.extractList({ data: {} }), []);
});

test("firma del evento de Payouts (ejemplo de la documentación)", () => {
  const secret = "prod_events_7b193c8afd7b47949f90d443cb1e1742";
  const body = {
    event: "transaction.updated",
    data: { transaction: { id: "04a6e53d-a244-4140-ab9e-48fa541f9fe5", payoutId: "p1", amountInCents: 7500000, status: "FAILED" } },
    signature: { properties: ["transaction.id", "transaction.status", "transaction.amountInCents"] },
    timestamp: 1747673128600,
  };
  body.signature.checksum = crypto
    .createHash("sha256")
    .update("04a6e53d-a244-4140-ab9e-48fa541f9fe5FAILED75000001747673128600" + secret)
    .digest("hex");
  assert.ok(wompi.verifyEventChecksum(body, secret, body.signature.checksum));
  body.data.transaction.status = "APPROVED";
  assert.ok(!wompi.verifyEventChecksum(body, secret));
});

test("bitácora de webhooks: no guarda documento ni cuenta del beneficiario", () => {
  const body = { data: { transaction: { id: "t1", payee: { name: "Juan", document: "123456789", bank: "BANCOLOMBIA", accountType: "SAVINGS", accountNumber: "1234567890" } } } };
  const stored = JSON.stringify(webhookEvents.redact(body));
  assert.ok(!stored.includes("1234567890") && !stored.includes("123456789") && !stored.includes("Juan"));
  assert.ok(stored.includes("7890"));
  assert.strictEqual(body.data.transaction.payee.accountNumber, "1234567890"); // el original no se toca
});

// Conexión falsa mínima para probar el ledger sin MySQL.
function fakeConn() {
  const ledger = new Set();
  const log = [];
  return {
    log,
    async query(sql, params) {
      log.push(sql.trim().split(/\s+/).slice(0, 3).join(" "));
      if (sql.includes("SELECT wtx_id FROM wallet_transactions")) {
        return [ledger.has(params[0]) ? [{ wtx_id: 1 }] : []];
      }
      if (sql.includes("INSERT INTO wallet_transactions")) {
        ledger.add(params[9]);
        return [{ insertId: ledger.size }];
      }
      return [{ affectedRows: 1 }];
    },
  };
}

test("ledger: crédito de venta, idempotencia y saldo insuficiente", async () => {
  const conn = fakeConn();
  const wallet = { wal_id: 7, wal_available_balance: 0, wal_pending_balance: 0, wal_processing_balance: 0 };

  const credit = { type: "SALE_CREDIT", idempotencyKey: "SALE_CREDIT:1", description: "venta", deltas: { AVAILABLE: 95000 }, totals: { salesGross: 100000, commission: 5000, net: 95000 } };
  assert.strictEqual(await applyMovement(conn, wallet, credit), true);
  assert.strictEqual(wallet.wal_available_balance, 95000);

  // Mismo evento otra vez (Wompi reintenta el webhook): no duplica.
  assert.strictEqual(await applyMovement(conn, wallet, credit), false);
  assert.strictEqual(wallet.wal_available_balance, 95000);

  // Reservar retiro: disponible → en proceso.
  await applyMovement(conn, wallet, { type: "WITHDRAWAL_HOLD", idempotencyKey: "WITHDRAWAL_HOLD:1", description: "r", deltas: { AVAILABLE: -95000, PROCESSING: 95000 } });
  assert.strictEqual(wallet.wal_available_balance, 0);
  assert.strictEqual(wallet.wal_processing_balance, 95000);

  // No se puede retirar más de lo que hay.
  await assert.rejects(
    applyMovement(conn, wallet, { type: "WITHDRAWAL_HOLD", idempotencyKey: "WITHDRAWAL_HOLD:2", description: "r", deltas: { AVAILABLE: -1, PROCESSING: 1 } }),
    /Saldo insuficiente/
  );

  // Retiro pagado: sale de "en proceso".
  await applyMovement(conn, wallet, { type: "WITHDRAWAL_PAID", idempotencyKey: "WITHDRAWAL_PAID:1", description: "p", deltas: { PROCESSING: -95000 }, totals: { withdrawn: 95000 } });
  assert.strictEqual(wallet.wal_processing_balance, 0);
});

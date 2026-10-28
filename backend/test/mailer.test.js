// ¿Hay correo configurado? (sin red):  npm test
const test = require("node:test");
const assert = require("node:assert");
const mailer = require("../src/utils/mailer");
const registerCode = require("../src/services/registerCode.service");

test("SMTP con usuario pero sin contraseña cuenta como no configurado", () => {
  const prev = { ...process.env };
  try {
    delete process.env.SMTP_HOST; delete process.env.SMTP_USER; delete process.env.SMTP_PASSWORD; delete process.env.SMTP_PASS;
    delete process.env.REGISTER_EMAIL_CODE;
    assert.strictEqual(mailer.isConfigured(), false);
    process.env.SMTP_HOST = "smtp.gmail.com";
    process.env.SMTP_USER = "mgyjmarket@gmail.com";
    assert.strictEqual(mailer.isConfigured(), false, "el instalador deja la contraseña vacía si se omite");
    assert.strictEqual(registerCode.required(), false, "sin correo no se exige código al registrarse");
    process.env.SMTP_PASSWORD = "abcdefghijklmnop";
    assert.strictEqual(mailer.isConfigured(), true);
    assert.strictEqual(registerCode.required(), true);
    process.env.REGISTER_EMAIL_CODE = "off";
    assert.strictEqual(registerCode.required(), false);
    delete process.env.SMTP_USER; delete process.env.SMTP_PASSWORD;
    assert.strictEqual(mailer.isConfigured(), true, "servidor SMTP sin usuario (pruebas locales)");
  } finally {
    process.env = prev;
  }
});

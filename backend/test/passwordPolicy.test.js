const test = require("node:test");
const assert = require("node:assert");
const policy = require("../src/utils/passwordPolicy");

const user = { email: "gabriel.vivas@gmail.com", username: "gvivas", firstName: "Gabriel", lastName: "Vivas Ortega", documentNumber: "1090123456" };

test("política: rechaza contraseñas débiles con un motivo claro", () => {
  const cases = {
    "corta1": /al menos 10/,
    "soloLetrasLargas": /letras y números/,
    "Contraseña123": /común/,
    "colombia2024": /común/,
    "abcdef123456": /común/,
    "Qwerty12345": /común/,
    "aaaa11112222": /4 veces/,
    "Gabriel2024xyz": /nombre|común/,
    "xx1090123456": /documento/,
    "vivasortega99": /nombre/,
  };
  for (const [pw, re] of Object.entries(cases)) {
    const problems = policy.check(pw, user);
    assert.ok(problems.some((p) => re.test(p)), `${pw} → ${problems.join(" | ")}`);
  }
});

test("política: acepta frases y claves aleatorias; admins necesitan 12", () => {
  for (const pw of ["sol-verde-82-rio", "Mi perro Toby come 3 veces", "Barco.Azul.77", "7usORUtsZcCYbHtM-A1"]) {
    assert.deepStrictEqual(policy.check(pw, user), [], pw);
  }
  assert.match(policy.check("Barco.Azul.7", { isAdmin: true }).join(), /^$/); // 12 exactos
  assert.match(policy.check("Barco.Azl.7", { isAdmin: true }).join(), /al menos 12/);
});

test("política: filtraciones solo si está activado (sin red en pruebas)", async () => {
  delete process.env.PASSWORD_BREACH_CHECK;
  assert.strictEqual(await policy.isBreached("password123"), false);
});

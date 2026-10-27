// Pruebas de PUNTA A PUNTA por HTTP contra MySQL real:  npm run test:db
//
// Levanta la API completa (src/app.js) en un puerto libre, sobre una base
// TEMPORAL (ver helpers/testDb.js), con un servidor SMTP local de prueba
// que recibe los correos (helpers/smtpSink.js). Cubre: recuperación de
// contraseña por correo, cambio de contraseña desde el perfil, cierre de
// sesiones, protección contra bloqueos provocados, catálogo con búsqueda
// / filtros / orden / paginación, especificaciones e imágenes antiguas.
const test = require("node:test");
const assert = require("node:assert");
const crypto = require("crypto");
const db = require("./helpers/testDb"); // fija el entorno de prueba ANTES de cargar la app
const { startSmtpSink } = require("./helpers/smtpSink");

const PNG_1PX = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const FRONTEND_URL = "http://localhost:5173";
const sha256 = (t) => crypto.createHash("sha256").update(t).digest("hex");

test("API de punta a punta", { skip: db.SKIP, timeout: 180000 }, async (t) => {
  await db.setup();
  const sink = await startSmtpSink();
  Object.assign(process.env, {
    SMTP_HOST: "127.0.0.1",
    SMTP_PORT: String(sink.port),
    SMTP_SECURE: "false",
    FRONTEND_URL,
    MAIL_FROM: "MGYJ MARKET <no-responder@test.local>",
    // Llaves falsas de sandbox: el checkout se crea, la aprobación se simula.
    WOMPI_ENV: "sandbox",
    WOMPI_PUBLIC_KEY: "pub_test_e2e",
    WOMPI_PRIVATE_KEY: "prv_test_e2e",
    WOMPI_INTEGRITY_SECRET: "test_integrity_e2e",
  });

  const app = require("../src/app");
  const pool = require("../src/config/database");
  const bcrypt = require("bcryptjs");
  const userModel = require("../src/models/user.model");
  const productModel = require("../src/models/product.model");
  const productSearch = require("../src/services/productSearch.service");

  const server = await new Promise((resolve) => { const s = app.listen(0, "127.0.0.1", () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}/api`;
  t.after(async () => {
    await new Promise((r) => server.close(() => r()));
    await sink.close();
    await pool.end();
    await db.cleanup();
  });

  // Petición HTTP. `ip` simula la IP del visitante (X-Forwarded-For; el
  // backend confía en ese header solo si viene de esta misma máquina).
  // Sin `ip`, cada petición usa una IP distinta (para no chocar con los
  // límites por IP, que se prueban aparte con IPs explícitas).
  let ipSeq = 0;
  const freshIp = () => { ipSeq += 1; return `10.200.${Math.floor(ipSeq / 250)}.${(ipSeq % 250) + 1}`; };
  async function call(method, path, { token, body, ip = freshIp() } = {}) {
    const headers = { "Content-Type": "application/json", "X-Forwarded-For": ip };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await res.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch { json = null; }
    return { status: res.status, body: json };
  }
  const login = (email, password, ip) => call("POST", "/auth/login", { body: { email, password }, ip });

  const uniq = Date.now().toString(36);
  async function mkUser(name, rol, password) {
    const id = await userModel.createUserTx({
      firstName: name, lastName: "Prueba", email: `${name}.${uniq}@test.local`, phone: null,
      passwordHash: await bcrypt.hash(password, 10), appRole: rol, username: `${name}_${uniq}`,
      documentNumber: `${name}${uniq}`.slice(0, 30),
    });
    return { id, email: `${name}.${uniq}@test.local`, password };
  }
  const linkFrom = (mail) => {
    const m = mail.decoded.match(/https?:\/\/[^\s"<>]+\/reset-password\?token=([a-f0-9]{64})/);
    assert.ok(m, "el correo trae el enlace de recuperación");
    return { link: m[0], token: m[1] };
  };

  // ============================================================
  await t.test("recuperación de contraseña por correo, de punta a punta", async () => {
    const u = await mkUser("recupera", "comprador", "ClaveVieja123");
    const old = await login(u.email, u.password, "10.1.0.1");
    assert.strictEqual(old.status, 200);

    // 1-6. Solicitud → token → correo con botón y enlace al frontend.
    const before = sink.messages.length;
    const r = await call("POST", "/auth/forgot-password", { body: { email: u.email.toUpperCase() } });
    assert.strictEqual(r.status, 200);
    const mail = await sink.next(before);
    assert.ok(mail.to.includes(u.email));
    assert.match(mail.decoded, /Restablecer contraseña/);
    const { link, token } = linkFrom(mail);
    assert.ok(link.startsWith(`${FRONTEND_URL}/reset-password?token=`), "usa FRONTEND_URL");
    // En la base solo está el hash del token.
    const [[row]] = await pool.query("SELECT pasr_token, pasr_expires_at > NOW(6) AS vigente FROM password_recoveries WHERE pasr_user_id = ? ORDER BY pasr_id DESC LIMIT 1", [u.id]);
    assert.strictEqual(row.pasr_token, sha256(token));
    assert.notStrictEqual(row.pasr_token, token);
    assert.strictEqual(Number(row.vigente), 1);

    // Correo inexistente: misma respuesta, ningún correo.
    const n = sink.messages.length;
    assert.strictEqual((await call("POST", "/auth/forgot-password", { body: { email: "nadie@test.local" } })).status, 200);
    await new Promise((res) => setTimeout(res, 300));
    assert.strictEqual(sink.messages.length, n);

    // 7-8. La pantalla valida el enlace y luego cambia la contraseña.
    assert.strictEqual((await call("POST", "/auth/reset-password/validate", { body: { token } })).status, 200);
    const mismatch = await call("POST", "/auth/reset-password", { body: { token, newPassword: "ClaveNueva456", confirmPassword: "Otra456789" } });
    assert.strictEqual(mismatch.status, 400);
    assert.match(mismatch.body.error, /no coinciden/);
    const short = await call("POST", "/auth/reset-password", { body: { token, newPassword: "corta", confirmPassword: "corta" } });
    assert.strictEqual(short.status, 400);
    const ok = await call("POST", "/auth/reset-password", { body: { token, newPassword: "ClaveNueva456", confirmPassword: "ClaveNueva456" } });
    assert.strictEqual(ok.status, 200);

    // Sesiones anteriores cerradas; contraseña vieja ya no sirve, la nueva sí.
    const me = await call("GET", "/auth/me", { token: old.body.token });
    assert.strictEqual(me.status, 401);
    assert.strictEqual(me.body.code, "SESSION_REVOKED");
    assert.strictEqual((await login(u.email, "ClaveVieja123", "10.1.0.1")).status, 401);
    assert.strictEqual((await login(u.email, "ClaveNueva456", "10.1.0.1")).status, 200);

    // Un solo uso.
    const reuse = await call("POST", "/auth/reset-password/validate", { body: { token } });
    assert.strictEqual(reuse.status, 410);
    assert.match(reuse.body.error, /ya fue utilizado/);
    assert.strictEqual((await call("POST", "/auth/reset-password", { body: { token, newPassword: "OtraClave789", confirmPassword: "OtraClave789" } })).status, 410);

    // Token inválido / con formato raro.
    const invalid = await call("POST", "/auth/reset-password/validate", { body: { token: "a".repeat(64) } });
    assert.strictEqual(invalid.status, 400);
    assert.strictEqual(invalid.body.error, "El enlace de recuperación no es válido.");
    assert.strictEqual((await call("POST", "/auth/reset-password/validate", { body: { token: "abc" } })).status, 400);

    // Token vencido.
    const b2 = sink.messages.length;
    await call("POST", "/auth/forgot-password", { body: { email: u.email } });
    const t2 = linkFrom(await sink.next(b2)).token;
    await pool.query("UPDATE password_recoveries SET pasr_expires_at = NOW(6) - INTERVAL 1 MINUTE WHERE pasr_token = ?", [sha256(t2)]);
    const expired = await call("POST", "/auth/reset-password/validate", { body: { token: t2 } });
    assert.strictEqual(expired.status, 410);
    assert.strictEqual(expired.body.error, "Este enlace de recuperación ha expirado. Solicita uno nuevo.");

    // Pedir otro enlace anula el anterior.
    const b3 = sink.messages.length;
    await call("POST", "/auth/forgot-password", { body: { email: u.email } });
    const t3 = linkFrom(await sink.next(b3)).token;
    const b4 = sink.messages.length;
    await call("POST", "/auth/forgot-password", { body: { email: u.email } });
    const t4 = linkFrom(await sink.next(b4)).token;
    assert.strictEqual((await call("POST", "/auth/reset-password/validate", { body: { token: t3 } })).status, 410);
    assert.strictEqual((await call("POST", "/auth/reset-password/validate", { body: { token: t4 } })).status, 200);
  });

  // ============================================================
  await t.test("cambio de contraseña desde el perfil y cierre de sesiones", async () => {
    const u = await mkUser("perfil", "comprador", "ClaveActual123");
    const s1 = (await login(u.email, u.password, "10.2.0.1")).body.token;
    const s2 = (await login(u.email, u.password, "10.2.0.2")).body.token;

    // Paso 1 del perfil: verificar la contraseña actual.
    const v1 = await call("POST", "/auth/verify-password", { token: s1, body: { currentPassword: "NoEsEsta1" } });
    assert.strictEqual(v1.status, 403);
    assert.strictEqual(v1.body.error, "La contraseña actual no es correcta.");
    assert.strictEqual((await call("POST", "/auth/verify-password", { token: s1, body: {} })).status, 400);
    assert.strictEqual((await call("POST", "/auth/verify-password", { token: s1, body: { currentPassword: u.password } })).status, 200);
    assert.strictEqual((await call("POST", "/auth/verify-password", { body: { currentPassword: u.password } })).status, 401); // sin sesión

    const wrong = await call("POST", "/auth/change-password", { token: s1, body: { currentPassword: "NoEsEsta1", newPassword: "ClaveNueva999", confirmPassword: "ClaveNueva999" } });
    assert.strictEqual(wrong.status, 403);
    assert.strictEqual(wrong.body.error, "La contraseña actual no es correcta.");
    const noCurrent = await call("POST", "/auth/change-password", { token: s1, body: { newPassword: "ClaveNueva999", confirmPassword: "ClaveNueva999" } });
    assert.strictEqual(noCurrent.status, 400);
    const mismatch = await call("POST", "/auth/change-password", { token: s1, body: { currentPassword: u.password, newPassword: "ClaveNueva999", confirmPassword: "ClaveNueva998" } });
    assert.strictEqual(mismatch.status, 400);
    const same = await call("POST", "/auth/change-password", { token: s1, body: { currentPassword: u.password, newPassword: u.password, confirmPassword: u.password } });
    assert.strictEqual(same.status, 400);
    // Nada de lo anterior cerró sesiones.
    assert.strictEqual((await call("GET", "/auth/me", { token: s2 })).status, 200);

    const ok = await call("POST", "/auth/change-password", { token: s1, body: { currentPassword: u.password, newPassword: "ClaveNueva999", confirmPassword: "ClaveNueva999" } });
    assert.strictEqual(ok.status, 200);
    for (const tk of [s1, s2]) {
      const me = await call("GET", "/auth/me", { token: tk });
      assert.strictEqual(me.status, 401);
      assert.strictEqual(me.body.code, "SESSION_REVOKED");
    }
    assert.strictEqual((await login(u.email, u.password, "10.2.0.1")).status, 401);
    const fresh = await login(u.email, "ClaveNueva999", "10.2.0.1");
    assert.strictEqual(fresh.status, 200);
    assert.strictEqual((await call("GET", "/auth/me", { token: fresh.body.token })).status, 200);
  });

  // ============================================================
  await t.test("un atacante no puede bloquear la cuenta de otra persona", async () => {
    const victim = await mkUser("victima", "comprador", "ClaveVictima123");
    const attacker = "66.66.66.66";
    for (let i = 0; i < 5; i++) assert.strictEqual((await login(victim.email, "mala" + i, attacker)).status, 401);
    const blocked = await login(victim.email, "otra-mala", attacker);
    assert.strictEqual(blocked.status, 429);
    assert.strictEqual(blocked.body.code, "PAIR_BLOCKED");
    // Ni con la contraseña correcta entra el atacante desde esa IP…
    assert.strictEqual((await login(victim.email, victim.password, attacker)).status, 429);
    // …pero la víctima, desde su conexión, entra normal.
    assert.strictEqual((await login(victim.email, victim.password, "77.77.77.77")).status, 200);
    const [[acc]] = await pool.query("SELECT acce_locked_until FROM accesses WHERE acce_user_id = ?", [victim.id]);
    assert.strictEqual(acc.acce_locked_until, null);
  });

  await t.test("ataque distribuido: modo protegido solo para dispositivos nuevos", async () => {
    const v = await mkUser("distribuida", "comprador", "ClaveCasa12345");
    const home = "88.88.88.88";
    assert.strictEqual((await login(v.email, v.password, home)).status, 200); // IP de confianza
    for (let i = 1; i <= 20; i++) await login(v.email, "mala" + i, `100.0.0.${i}`);
    // El dueño, desde su IP de siempre, sigue entrando.
    assert.strictEqual((await login(v.email, v.password, home)).status, 200);
    // Desde un dispositivo nuevo, aun con la clave correcta, queda en pausa.
    const fromNew = await login(v.email, v.password, "99.99.99.99");
    assert.strictEqual(fromNew.status, 423);
    assert.strictEqual(fromNew.body.code, "ACCOUNT_PROTECTED");
    // Restablecer la contraseña por correo levanta la protección.
    const b = sink.messages.length;
    await call("POST", "/auth/forgot-password", { body: { email: v.email } });
    const token = linkFrom(await sink.next(b)).token;
    assert.strictEqual((await call("POST", "/auth/reset-password", { body: { token, newPassword: "ClaveNuevaCasa1", confirmPassword: "ClaveNuevaCasa1" } })).status, 200);
    assert.strictEqual((await login(v.email, "ClaveNuevaCasa1", "99.99.99.99")).status, 200);
  });

  await t.test("credential stuffing: una IP que prueba muchas cuentas queda frenada", async () => {
    const ip = "55.55.55.55";
    let blockedAt = null;
    for (let i = 1; i <= 60 && !blockedAt; i++) {
      const r = await login(`no-existe-${i}-${uniq}@test.local`, "x", ip);
      if (r.status === 429) blockedAt = i;
      else assert.strictEqual(r.status, 401);
    }
    assert.ok(blockedAt && blockedAt <= 51, `bloqueada en el intento ${blockedAt}`);
    // Otra IP no se ve afectada.
    assert.strictEqual((await login(`no-existe-x-${uniq}@test.local`, "x", "55.55.55.56")).status, 401);
  });

  // ============================================================
  const seller = await mkUser("tienda", "vendedor", "ClaveTienda123");
  const buyer = await mkUser("cliente", "comprador", "ClaveCliente123");
  const [cats] = await pool.query("SELECT cate_id, cate_code FROM categories");
  const catId = (code) => cats.find((c) => c.cate_code === code)?.cate_id ?? cats[0].cate_id;
  const SPECS_10 = [
    ["Marca", "Samsung"], ["Modelo", "Galaxy A54"], ["Color", "Negro"], ["Memoria RAM", "8 GB"], ["Almacenamiento", "256 GB"],
    ["Procesador", "Exynos 1380"], ["Pantalla", "6.4 pulgadas"], ["Batería", "5000 mAh"], ["Sistema operativo", "Android 14"], ["Garantía", "12 meses"],
  ].map(([label, value]) => ({ label, value }));
  const seed = [
    ["Teléfono Samsung Galaxy A54", "ELEC", 1500000, SPECS_10],
    ["Celular Galaxy Negro Samsung", "ELEC", 1200000],
    ["Celular Samsung Galaxy S23", "ELEC", 3200000],
    ["iPhone 15", "ELEC", 4000000],
    ["iPhone 15 Pro", "ELEC", 5000000],
    ["iPhone 15 Pro Max", "ELEC", 6000000],
    ["iPhone 14", "ELEC", 3000000],
    ["Funda transparente", "ELEC", 30000, [], "Compatible con iPhone 15 y iPhone 15 Pro"],
    ["Computador portátil Lenovo IdeaPad", "ELEC", 2800000],
    ["Audífonos Sony inalámbricos", "ELEC", 900000],
    ["Cámara Canon EOS Rebel", "ELEC", 2500000],
    ["Televisor LG 55 pulgadas", "ELEC", 2200000],
    ["Camisa deportiva Nike Hombre", "ROPA", 120000],
  ];
  const ids = {};
  for (const [name, code, price, specs = [], description = `Descripción de ${name}`] of seed) {
    ids[name] = await productModel.create({
      sellerId: seller.id, categoryId: catId(code), name, description, price, stock: 5, images: [], specifications: specs, location: "Bogotá",
    });
  }
  // Uno pausado y uno eliminado: no deben salir en el catálogo.
  const pausedId = await productModel.create({ sellerId: seller.id, categoryId: catId("ELEC"), name: "Samsung pausado", description: "x", price: 1000, stock: 1, images: [], specifications: [] });
  await productModel.update(pausedId, { estado: "pausado" });
  const deletedId = await productModel.create({ sellerId: seller.id, categoryId: catId("ELEC"), name: "Samsung eliminado", description: "x", price: 1000, stock: 1, images: [], specifications: [] });
  await productModel.softDelete(deletedId);
  productSearch.invalidate();

  const names = async (query) => (await call("GET", `/products?limit=60&${query}`)).body.products.map((p) => p.name);
  const searchNames = (q) => names(`search=${encodeURIComponent(q)}`);
  const SAMSUNG = ["Teléfono Samsung Galaxy A54", "Celular Galaxy Negro Samsung", "Celular Samsung Galaxy S23"];

  await t.test("catálogo: búsqueda tolerante en el servidor", async () => {
    assert.deepStrictEqual(await searchNames("telefono"), await searchNames("teléfono"));
    assert.strictEqual((await searchNames("telefono"))[0], "Teléfono Samsung Galaxy A54");
    assert.strictEqual((await searchNames("cámara"))[0], "Cámara Canon EOS Rebel");
    assert.deepStrictEqual(await searchNames("camara"), await searchNames("cámara"));
    assert.strictEqual((await searchNames("audifonos"))[0], "Audífonos Sony inalámbricos");
    assert.deepStrictEqual(await searchNames("audífonos"), await searchNames("audifonos"));
    const samsung = await searchNames("samsung");
    assert.deepStrictEqual([...samsung].sort(), [...SAMSUNG].sort()); // ni pausado ni eliminado
    for (const q of ["SAMSUNG", "Samsung", "SaMsUnG"]) assert.deepStrictEqual(await searchNames(q), samsung);
    for (const q of ["samsng", "samsumg", "samsun", "sams"]) {
      const r = await searchNames(q);
      for (const n of SAMSUNG) assert.ok(r.includes(n), `${q} → ${n}`);
    }
    for (const q of ["computador", "computdor", "computad", "comput"]) {
      assert.strictEqual((await searchNames(q))[0], "Computador portátil Lenovo IdeaPad", q);
    }
    for (const q of ["telefo", "telofono"]) assert.strictEqual((await searchNames(q))[0], "Teléfono Samsung Galaxy A54", q);
    const ip15 = await searchNames("iphone 15");
    assert.deepStrictEqual(ip15.slice(0, 3), ["iPhone 15", "iPhone 15 Pro", "iPhone 15 Pro Max"]);
    assert.ok(!ip15.includes("iPhone 14"));
    assert.deepStrictEqual((await searchNames("iphone 15 pro")).slice(0, 2), ["iPhone 15 Pro", "iPhone 15 Pro Max"]);
    const pro = await searchNames("iphone pro");
    assert.ok(pro.includes("iPhone 15 Pro") && pro.includes("iPhone 15 Pro Max"));
    const cs = await searchNames("celular samsung");
    assert.deepStrictEqual([...cs].sort(), [...(await searchNames("samsung celular"))].sort());
    assert.ok(cs.includes("Celular Galaxy Negro Samsung") && cs.includes("Celular Samsung Galaxy S23"));
    assert.strictEqual((await searchNames("celular samsung negro"))[0], "Celular Galaxy Negro Samsung");
    // Especificaciones también cuentan (Exynos solo está en una especificación).
    assert.deepStrictEqual(await searchNames("exynos"), ["Teléfono Samsung Galaxy A54"]);
    assert.deepStrictEqual(await searchNames("televisor"), ["Televisor LG 55 pulgadas"]);
    const none = await call("GET", "/products?search=xyzqwerty");
    assert.strictEqual(none.body.total, 0);
    assert.deepStrictEqual(none.body.products, []);
  });

  await t.test("catálogo: filtros, orden y paginación en el servidor", async () => {
    const p1 = await call("GET", "/products?page=1&limit=5");
    assert.strictEqual(p1.status, 200);
    for (const k of ["products", "page", "limit", "total", "totalPages"]) assert.ok(k in p1.body, k);
    assert.strictEqual(p1.body.total, seed.length);
    assert.strictEqual(p1.body.totalPages, Math.ceil(seed.length / 5));
    assert.strictEqual(p1.body.products.length, 5);
    const p2 = await call("GET", "/products?page=2&limit=5");
    assert.strictEqual(p2.body.page, 2);
    const overlap = p1.body.products.filter((a) => p2.body.products.some((b) => b.id === a.id));
    assert.strictEqual(overlap.length, 0);
    const last = await call("GET", `/products?page=${p1.body.totalPages}&limit=5`);
    assert.strictEqual(last.body.products.length, seed.length - 5 * (p1.body.totalPages - 1));
    assert.ok(!("sellerEmail" in p1.body.products[0]));

    assert.deepStrictEqual(await names("category=ropa"), ["Camisa deportiva Nike Hombre"]);
    assert.deepStrictEqual(await names("search=samsung&category=ropa"), []);
    const asc = (await call("GET", "/products?limit=60&sort=precio-asc")).body.products.map((p) => p.price);
    assert.deepStrictEqual(asc, [...asc].sort((a, b) => a - b));
    const ranged = (await call("GET", "/products?limit=60&minPrice=1000000&maxPrice=3000000")).body.products;
    assert.ok(ranged.length > 0 && ranged.every((p) => p.price >= 1000000 && p.price <= 3000000));
    const searchPaged = await call("GET", "/products?search=iphone&limit=2&page=2");
    assert.strictEqual(searchPaged.body.products.length, 2);
    assert.ok(searchPaged.body.total >= 4);
    // Pausado: visible en su página (como antes); eliminado: 404.
    assert.strictEqual((await call("GET", `/products/${pausedId}`)).status, 200);
    assert.strictEqual((await call("GET", `/products/${deletedId}`)).status, 404);
  });

  await t.test("especificaciones: se guardan y se muestran las 10; 11 es error", async () => {
    const got = await call("GET", `/products/${ids["Teléfono Samsung Galaxy A54"]}`);
    assert.deepStrictEqual(got.body.product.specifications, SPECS_10);
    const sellerToken = (await login(seller.email, seller.password, "10.3.0.1")).body.token;
    const body = { name: "Producto con 10 specs", description: "Prueba", price: 50000, stock: 2, category: "electronica", images: [PNG_1PX], specifications: SPECS_10, contentDeclaration: true };
    // Sin la declaración del vendedor (derechos sobre imágenes / veracidad) no se publica.
    const noDecl = await call("POST", "/products", { token: sellerToken, body: { ...body, contentDeclaration: undefined } });
    assert.strictEqual(noDecl.status, 400);
    const created = await call("POST", "/products", { token: sellerToken, body });
    assert.strictEqual(created.status, 201);
    const [[decl]] = await pool.query("SELECT cons_type, cons_reference_id FROM user_consents WHERE cons_user_id = ? AND cons_type = 'SELLER_CONTENT'", [seller.id]);
    assert.strictEqual(Number(decl.cons_reference_id), created.body.product.id);
    const again = await call("GET", `/products/${created.body.product.id}`);
    assert.strictEqual(again.body.product.specifications.length, 10);
    assert.deepStrictEqual(again.body.product.specifications.map((s) => s.label), SPECS_10.map((s) => s.label));
    const eleven = await call("POST", "/products", { token: sellerToken, body: { ...body, specifications: [...SPECS_10, { label: "Extra", value: "11" }] } });
    assert.strictEqual(eleven.status, 400);
    // Las publicaciones del vendedor (incluida la pausada) se piden aparte.
    const mine = await call("GET", "/products/mine", { token: sellerToken });
    assert.ok(mine.body.products.some((p) => p.id === pausedId));
    assert.ok(!mine.body.products.some((p) => p.id === deletedId));
  });

  await t.test("imágenes antiguas en Base64 (avatar y chat) se siguen viendo", async () => {
    await pool.query("UPDATE users SET user_avatar_url = ? WHERE user_id = ?", [PNG_1PX, seller.id]);
    const prod = await call("GET", `/products/${ids["iPhone 15"]}`);
    assert.strictEqual(prod.body.product.sellerInfo.avatar, PNG_1PX);

    const buyerToken = (await login(buyer.email, buyer.password, "10.4.0.1")).body.token;
    const me = await call("GET", "/auth/me", { token: buyerToken });
    assert.strictEqual(me.status, 200);
    const conv = await call("POST", "/conversations/start", { token: buyerToken, body: { productId: ids["iPhone 15"] } });
    assert.strictEqual(conv.status, 200);
    const convId = conv.body.conversationId;
    // Abrir el chat desde un producto ya no envía nada solo: el texto sobre
    // el producto vuelve como sugerencia y el vendedor no ve un chat vacío.
    assert.match(conv.body.suggestedMessage, /iPhone 15/);
    const [[{ n: enviados }]] = await pool.query("SELECT COUNT(*) AS n FROM messages WHERE mess_conv_id = ?", [convId]);
    assert.strictEqual(Number(enviados), 0);
    const sellerTk = (await login(seller.email, seller.password, "10.4.0.2")).body.token;
    const verLista = async () => (await call("GET", "/conversations", { token: sellerTk })).body.conversations.some((c) => c.id === convId);
    assert.strictEqual(await verLista(), false);
    assert.ok((await call("GET", "/conversations", { token: buyerToken })).body.conversations.some((c) => c.id === convId));
    // Mensaje de foto guardado con el sistema anterior (base64 en la base).
    await pool.query("INSERT INTO messages (mess_conv_id, mess_sender_id, mess_content, mess_is_read) VALUES (?, ?, ?, 0)", [convId, seller.id, PNG_1PX]);
    assert.strictEqual(await verLista(), true, "con el primer mensaje, el vendedor ya ve la conversación");
    // Mensaje de foto nuevo: se guarda como archivo.
    const sent = await call("POST", `/conversations/${convId}/messages`, { token: buyerToken, body: { content: PNG_1PX } });
    assert.strictEqual(sent.status, 201);
    assert.match(sent.body.message.content, /^\/uploads\/chat\/[a-f0-9]{32}\.png$/);
    const file = await fetch(base.replace(/\/api$/, "") + sent.body.message.content);
    assert.strictEqual(file.status, 200);

    const msgs = await call("GET", `/conversations/${convId}/messages`, { token: buyerToken });
    const legacy = msgs.body.messages.find((m) => m.content === PNG_1PX);
    assert.ok(legacy && legacy.is_image, "la foto antigua en base64 sigue llegando como imagen");
    assert.ok(msgs.body.messages.some((m) => m.content === sent.body.message.content && m.is_image));
  });

  await t.test("registro: consentimiento explícito obligatorio y guardado; sexo opcional", async () => {
    const [[docType]] = await pool.query("SELECT doty_id FROM document_types ORDER BY doty_id LIMIT 1");
    const base = {
      firstName: "Nueva", lastName: "Persona", documentTypeId: String(docType.doty_id), documentNumber: `DOC${uniq}`,
      email: `nueva.${uniq}@test.local`, username: `nueva_${uniq}`, password: "ClaveSegura123", confirmPassword: "ClaveSegura123",
      rol: "comprador", telefono: "300 123 4567", departmentCode: "05", cityCode: "05001", address: "Calle 10 # 20-30",
    };
    const sinConsentimiento = await call("POST", "/auth/register", { body: base });
    assert.strictEqual(sinConsentimiento.status, 400);
    assert.ok(sinConsentimiento.body.fields.acceptTerms);
    // Validaciones del servidor: ciudad de otro departamento, contraseñas distintas, sin teléfono.
    const badCity = await call("POST", "/auth/register", { body: { ...base, acceptTerms: true, departmentCode: "11" } });
    assert.ok(badCity.status === 400 && badCity.body.fields.cityCode);
    const badConfirm = await call("POST", "/auth/register", { body: { ...base, acceptTerms: true, confirmPassword: "Otra123456" } });
    assert.ok(badConfirm.status === 400 && badConfirm.body.fields.confirmPassword);
    const noPhone = await call("POST", "/auth/register", { body: { ...base, acceptTerms: true, telefono: "" } });
    assert.ok(noPhone.status === 400 && noPhone.body.fields.phoneNumber);

    // Con los datos válidos, primero llega un código al correo (SMTP configurado).
    const antes = sink.messages.length;
    const pide = await call("POST", "/auth/register", { body: { ...base, acceptTerms: true } }); // sin sexo: es opcional
    assert.strictEqual(pide.status, 428, JSON.stringify(pide.body));
    assert.strictEqual(pide.body.code, "EMAIL_CODE_REQUIRED");
    const correo = await sink.next(antes);
    assert.ok(correo.to.includes(base.email));
    const codigo = (correo.decoded.match(/(\d{6}) es tu código/) || [])[1];
    assert.ok(codigo, "el asunto trae el código de 6 dígitos");
    const [[guardado]] = await pool.query("SELECT evco_code_hash FROM email_verification_codes WHERE evco_email = ?", [base.email]);
    assert.strictEqual(guardado.evco_code_hash, sha256(`${base.email}:${codigo}`), "en la base solo queda el hash");
    // Reenviar enseguida: hay que esperar.
    assert.strictEqual((await call("POST", "/auth/register/resend-code", { body: { email: base.email } })).status, 429);
    // Código equivocado: error en el campo y sin cuenta creada.
    const malo = await call("POST", "/auth/register", { body: { ...base, acceptTerms: true, emailCode: codigo === "000000" ? "111111" : "000000" } });
    assert.strictEqual(malo.status, 400);
    assert.ok(malo.body.fields.emailCode);
    assert.strictEqual((await call("POST", "/auth/login", { body: { email: base.email, password: base.password } })).status, 401);

    const ok = await call("POST", "/auth/register", { body: { ...base, acceptTerms: true, emailCode: codigo } });
    assert.strictEqual(ok.status, 201, JSON.stringify(ok.body));
    // El código sirve una sola vez.
    const [[{ quedan }]] = await pool.query("SELECT COUNT(*) AS quedan FROM email_verification_codes WHERE evco_email = ?", [base.email]);
    assert.strictEqual(Number(quedan), 0);
    assert.deepStrictEqual(
      [ok.body.user.department, ok.body.user.city, ok.body.user.cityCode, ok.body.user.address],
      ["Antioquia", "Medellín", "05001", "Calle 10 # 20-30"]
    );
    // Se puede iniciar sesión con el nombre de usuario (no solo con el correo).
    assert.strictEqual((await login(base.username, base.password, "10.6.0.1")).status, 200);
    // Y cambiar la ubicación desde el perfil.
    const tk = ok.body.token;
    const upd = await call("PATCH", "/auth/me", { token: tk, body: { departmentCode: "11", cityCode: "11001", address: "Carrera 7 # 72-41" } });
    assert.strictEqual(upd.status, 200);
    assert.strictEqual(upd.body.user.city, "Bogotá, D.C.");
    const col = await call("GET", "/catalogs/colombia");
    assert.strictEqual(col.body.departments.length, 33);
    const [rows] = await pool.query("SELECT cons_type, cons_version, cons_ip FROM user_consents WHERE cons_user_id = ? ORDER BY cons_type", [ok.body.user.id]);
    assert.deepStrictEqual(rows.map((r) => r.cons_type), ["PRIVACY", "TERMS"]);
    assert.ok(rows.every((r) => r.cons_version && r.cons_ip));
  });

  await t.test("reseñas: se pueden reportar y un admin las retira", async () => {
    const admin = await mkUser("moderador", "admin", "ClaveAdmin123");
    const pid = ids["iPhone 15 Pro"];
    const [ins] = await pool.query("INSERT INTO comments (comm_user_id, comm_prod_id, comm_content, comm_rating) VALUES (?, ?, ?, 5)", [buyer.id, pid, "Reseña falsa de prueba"]);
    const reviewId = ins.insertId;
    const sellerToken = (await login(seller.email, seller.password, "10.5.0.1")).body.token;
    const buyerToken = (await login(buyer.email, buyer.password, "10.5.0.2")).body.token;
    const adminToken = (await login(admin.email, admin.password, "10.5.0.3")).body.token;
    assert.strictEqual((await call("POST", `/products/reviews/${reviewId}/report`, { token: buyerToken, body: { reason: "x" } })).status, 400); // la propia no
    assert.strictEqual((await call("POST", `/products/reviews/${reviewId}/report`, { token: sellerToken, body: { reason: "Es falsa" } })).status, 200);
    const reported = await call("GET", "/admin/reviews?filter=reported", { token: adminToken });
    const item = reported.body.reviews.find((r) => r.id === reviewId);
    assert.ok(item && item.reports === 1 && item.reasons.includes("Es falsa"));
    assert.strictEqual((await call("GET", "/admin/reviews", { token: sellerToken })).status, 403); // solo admin
    assert.strictEqual((await call("DELETE", `/admin/reviews/${reviewId}`, { token: adminToken, body: { reason: "Reseña falsa" } })).status, 200);
    const prod = await call("GET", `/products/${pid}`);
    assert.ok(!prod.body.product.reviews.some((r) => Number(r.id) === reviewId));
    const [[mod]] = await pool.query("SELECT mode_action FROM moderations WHERE mode_comm_id = ?", [reviewId]);
    assert.strictEqual(mod.mode_action, "DELETE_REVIEW");
    // El autor también puede borrar su propia reseña.
    const [ins2] = await pool.query("INSERT INTO comments (comm_user_id, comm_prod_id, comm_content, comm_rating) VALUES (?, ?, ?, 4)", [buyer.id, pid, "Mi reseña"]);
    assert.strictEqual((await call("DELETE", `/products/reviews/${ins2.insertId}`, { token: sellerToken })).status, 404);
    assert.strictEqual((await call("DELETE", `/products/reviews/${ins2.insertId}`, { token: buyerToken })).status, 200);
  });

  await t.test("favoritos: guardar, listar, quitar; solo con sesión", async () => {
    const tk = (await login(buyer.email, buyer.password, "10.7.0.1")).body.token;
    const pid = ids["iPhone 15"];
    assert.strictEqual((await call("PUT", `/favorites/${pid}`)).status, 401);
    assert.strictEqual((await call("PUT", `/favorites/${pid}`, { token: tk })).status, 200);
    assert.strictEqual((await call("PUT", `/favorites/${pid}`, { token: tk })).status, 200); // idempotente
    assert.deepStrictEqual((await call("GET", "/favorites/ids", { token: tk })).body.ids, [pid]);
    const list = await call("GET", "/favorites", { token: tk });
    assert.deepStrictEqual(list.body.products.map((p) => p.name), ["iPhone 15"]);
    assert.strictEqual((await call("PUT", "/favorites/99999999", { token: tk })).status, 404);
    assert.strictEqual((await call("DELETE", `/favorites/${pid}`, { token: tk })).status, 200);
    assert.deepStrictEqual((await call("GET", "/favorites/ids", { token: tk })).body.ids, []);
  });

  await t.test("reseñas: solo quien compró", async () => {
    const buyerToken = (await login(buyer.email, buyer.password, "10.4.0.1")).body.token;
    const r = await call("POST", `/products/${ids["iPhone 15"]}/reviews`, { token: buyerToken, body: { comment: "Muy bueno", rating: 5 } });
    assert.strictEqual(r.status, 403);
    const e = await call("GET", `/products/${ids["iPhone 15"]}/review-eligibility`, { token: buyerToken });
    assert.deepStrictEqual(e.body, { canReview: false, reason: "NOT_PURCHASED" });
    assert.strictEqual((await call("GET", `/products/${ids["iPhone 15"]}/review-eligibility`)).status, 401);
  });

  await t.test("compra → correos → vendedor despacha con guía → comprador lo ve", async () => {
    const payments = require("../src/services/payment.service");
    const { afterPaid } = require("../src/controllers/payment.controller");
    const buyerTk = (await login(buyer.email, buyer.password, "10.8.0.1")).body.token;
    const sellerTk = (await login(seller.email, seller.password, "10.8.0.2")).body.token;
    const pid = ids["Audífonos Sony inalámbricos"];

    assert.strictEqual((await call("PUT", "/cart/items", { token: buyerTk, body: { productId: pid, quantity: 1 } })).status, 200);
    // Datos de entrega basura: rechazados campo por campo.
    const junk = await call("POST", "/payments/checkout", {
      token: buyerTk, body: { address: "asdgrfg", city: "fgfvb", region: "x", phone: "123", paymentMethod: "online" },
    });
    assert.strictEqual(junk.status, 400);
    assert.deepStrictEqual(Object.keys(junk.body.fields).sort(), ["address", "city", "phone"]);
    const co = await call("POST", "/payments/checkout", {
      token: buyerTk,
      body: { address: "Calle 10 # 5-20", city: "Medellín", region: "Antioquia", phone: "300 123 4567", paymentMethod: "online" },
    });
    assert.strictEqual(co.status, 201, JSON.stringify(co.body));
    const [[ord]] = await pool.query("SELECT ord_phone, ord_region FROM orders WHERE ord_id = ?", [co.body.orderId]);
    assert.strictEqual(ord.ord_phone, "300 123 4567");
    assert.strictEqual(ord.ord_region, "Antioquia");

    // Wompi aprueba (simulado): correo al comprador y al vendedor.
    const before = sink.messages.length;
    await afterPaid(await payments.processWompiTransaction({
      id: `tx-${co.body.reference}`, reference: co.body.reference, status: "APPROVED",
      amount_in_cents: co.body.amountInCents, currency: "COP", payment_method_type: "CARD",
    }, "WEBHOOK"));
    const m1 = await sink.next(before);
    const m2 = await sink.next(before + 1);
    const toBuyer = [m1, m2].find((m) => m.to.includes(buyer.email));
    const toSeller = [m1, m2].find((m) => m.to.includes(seller.email));
    assert.ok(toBuyer && toSeller, "llegan los dos correos");
    assert.match(toBuyer.decoded, new RegExp(`#${co.body.orderId}`));
    assert.match(toSeller.decoded, /Audífonos Sony/);

    // Solo vendedores ven /sales; el vendedor ve el pedido con los datos de entrega.
    assert.strictEqual((await call("GET", "/sales/orders", { token: buyerTk })).status, 403);
    const sales = await call("GET", "/sales/orders", { token: sellerTk });
    assert.strictEqual(sales.status, 200);
    const sale = sales.body.orders.find((o) => Number(o.id) === Number(co.body.orderId));
    assert.ok(sale, "el pedido aparece en Mis ventas");
    assert.strictEqual(sale.phone, "300 123 4567");
    assert.strictEqual(sale.region, "Antioquia");
    assert.strictEqual(sale.shipment, null);

    // Validaciones del despacho.
    const ship = (body, tk = sellerTk) => call("POST", `/sales/orders/${co.body.orderId}/ship`, { token: tk, body });
    assert.strictEqual((await ship({ carrier: "Inventada", trackingNumber: "1" })).status, 400);
    assert.strictEqual((await ship({ carrier: "Servientrega", trackingNumber: "" })).status, 400);
    const other = await mkUser("otrovende", "vendedor", "ClaveOtro123");
    const otherTk = (await login(other.email, other.password, "10.8.0.3")).body.token;
    assert.strictEqual((await ship({ carrier: "Servientrega", trackingNumber: "123" }, otherTk)).status, 404);

    const b2 = sink.messages.length;
    const ok = await ship({ carrier: "Servientrega", trackingNumber: "7001234567", note: "Llega en 2 días" });
    assert.strictEqual(ok.status, 200, JSON.stringify(ok.body));
    const shipped = await sink.next(b2);
    assert.ok(shipped.to.includes(buyer.email));
    assert.match(shipped.decoded, /7001234567/);

    // Corregir la guía no duplica el envío.
    assert.strictEqual((await ship({ carrier: "Coordinadora", trackingNumber: "C-99" })).status, 200);
    const [[cnt]] = await pool.query("SELECT COUNT(*) AS n FROM order_shipments WHERE shp_order_id = ?", [co.body.orderId]);
    assert.strictEqual(Number(cnt.n), 1);

    // El comprador lo ve en Mis compras.
    const mine = await call("GET", "/payments/orders", { token: buyerTk });
    const o = mine.body.orders.find((x) => Number(x.id) === Number(co.body.orderId));
    assert.strictEqual(o.shipments.length, 1);
    assert.strictEqual(o.shipments[0].carrier, "Coordinadora");
    assert.strictEqual(o.shipments[0].trackingNumber, "C-99");
  });

  await t.test("tiempo real: el mensaje llega al instante por SSE", async () => {
    const sellerTk = (await login(seller.email, seller.password, "10.9.0.1")).body.token;
    const buyerTk = (await login(buyer.email, buyer.password, "10.9.0.2")).body.token;
    assert.strictEqual((await call("POST", "/realtime/ticket")).status, 401);
    assert.strictEqual((await call("GET", "/realtime/stream?ticket=nada")).status, 401);

    const { ticket } = (await call("POST", "/realtime/ticket", { token: sellerTk })).body;
    const ctrl = new AbortController();
    const res = await fetch(`${base}/realtime/stream?ticket=${ticket}`, { signal: ctrl.signal });
    assert.strictEqual(res.status, 200);
    assert.match(res.headers.get("content-type"), /text\/event-stream/);
    // El ticket es de un solo uso.
    assert.strictEqual((await call("GET", `/realtime/stream?ticket=${ticket}`)).status, 401);

    const reader = res.body.getReader();
    let buf = "";
    const waitFor = async (re) => {
      const limit = Date.now() + 5000;
      while (!re.test(buf)) {
        if (Date.now() > limit) throw new Error("no llegó el evento: " + buf);
        const { value, done } = await reader.read();
        if (done) break;
        buf += Buffer.from(value).toString("utf8");
      }
    };
    await waitFor(/event: ready/);

    const conv = await call("POST", "/conversations/start", { token: buyerTk, body: { productId: ids["iPhone 14"] } });
    const convId = conv.body.conversation?.id ?? conv.body.id ?? conv.body.conversationId;
    assert.ok(convId, JSON.stringify(conv.body));
    assert.strictEqual((await call("POST", `/conversations/${convId}/messages`, { token: buyerTk, body: { content: "¿Sigue disponible?" } })).status, 201);
    await waitFor({ test: (b) => b.includes(`event: message\ndata: {"conversationId":${convId}}`) });
    await waitFor(/event: notification/);
    ctrl.abort();
  });

  await t.test("verificación en dos pasos para administradores", async () => {
    const totp = require("../src/utils/totp");
    const admin = await mkUser("jefe", "admin", "ClaveJefe1234");
    const tk = (await login(admin.email, admin.password, "10.11.0.1")).body.token;
    assert.strictEqual((await call("GET", "/auth/2fa", { token: tk })).body.enabled, false);

    assert.strictEqual((await call("POST", "/auth/2fa/setup", { token: tk, body: { password: "mala" } })).status, 401);
    const setup = await call("POST", "/auth/2fa/setup", { token: tk, body: { password: admin.password } });
    assert.strictEqual(setup.status, 200);
    assert.match(setup.body.qr, /^data:image\/png;base64,/);
    assert.match(setup.body.otpauthUrl, /^otpauth:\/\/totp\//);
    const secret = setup.body.secret;
    // En la base el secreto está cifrado.
    const [[acc]] = await pool.query("SELECT acce_totp_secret FROM accesses WHERE acce_user_id = ?", [admin.id]);
    assert.ok(!acc.acce_totp_secret.includes(secret));

    assert.strictEqual((await call("POST", "/auth/2fa/enable", { token: tk, body: { code: "000000" } })).status, 400);
    const step = totp.currentStep();
    const en = await call("POST", "/auth/2fa/enable", { token: tk, body: { code: totp.codeAt(secret, step) } });
    assert.strictEqual(en.status, 200);
    assert.strictEqual(en.body.recoveryCodes.length, 8);

    // Login: la contraseña sola ya no entrega sesión.
    const first = await login(admin.email, admin.password, "10.11.0.1");
    assert.strictEqual(first.status, 200);
    assert.strictEqual(first.body.twoFactorRequired, true);
    assert.ok(!first.body.token);
    // El token intermedio no sirve como sesión.
    assert.strictEqual((await call("GET", "/auth/me", { token: first.body.challenge })).status, 401);
    const second = (code) => call("POST", "/auth/login/2fa", { body: { challenge: first.body.challenge, code }, ip: "10.11.0.1" });
    // El código usado para activar no se puede reutilizar.
    assert.strictEqual((await second(totp.codeAt(secret, step))).status, 401);
    const ok = await second(totp.codeAt(secret, step + 1));
    assert.strictEqual(ok.status, 200);
    assert.ok(ok.body.token);
    assert.strictEqual((await call("GET", "/auth/me", { token: ok.body.token })).status, 200);

    // Código de respaldo: sirve una sola vez.
    const rc = en.body.recoveryCodes[0];
    assert.strictEqual((await second(rc)).status, 200);
    assert.strictEqual((await second(rc)).status, 401);
    assert.strictEqual((await call("GET", "/auth/2fa", { token: ok.body.token })).body.recoveryCodesLeft, 7);

    // ADMIN_REQUIRE_2FA: un admin sin 2FA no entra al panel.
    const other = await mkUser("jefe2", "admin", "ClaveJefe1234");
    const otk = (await login(other.email, other.password, "10.11.0.2")).body.token;
    process.env.ADMIN_REQUIRE_2FA = "true";
    try {
      const blocked = await call("GET", "/admin/overview", { token: otk });
      assert.strictEqual(blocked.status, 403);
      assert.strictEqual(blocked.body.code, "2FA_REQUIRED");
      assert.strictEqual((await call("GET", "/admin/overview", { token: ok.body.token })).status, 200);
      assert.strictEqual((await call("POST", "/auth/2fa/disable", { token: ok.body.token, body: { password: admin.password, code: en.body.recoveryCodes[1] } })).status, 403);
    } finally {
      delete process.env.ADMIN_REQUIRE_2FA;
    }

    // Desactivar: contraseña + código.
    assert.strictEqual((await call("POST", "/auth/2fa/disable", { token: ok.body.token, body: { password: admin.password, code: "123456" } })).status, 400);
    assert.strictEqual((await call("POST", "/auth/2fa/disable", { token: ok.body.token, body: { password: admin.password, code: en.body.recoveryCodes[1] } })).status, 200);
    const plain = await login(admin.email, admin.password, "10.11.0.1");
    assert.ok(plain.body.token);
  });

  await t.test("política de contraseñas: registro, cambio, historial y aviso al entrar", async () => {
    const u = await mkUser("politica", "comprador", "Clave1234");
    // Contraseña vieja que ya no cumple (9 caracteres): entra, pero con aviso.
    const first = await login(u.email, "Clave1234", "10.12.0.1");
    assert.strictEqual(first.status, 200);
    assert.strictEqual(first.body.passwordWeak, true);
    const tk = first.body.token;
    const change = (currentPassword, newPassword, token = tk) =>
      call("POST", "/auth/change-password", { token, body: { currentPassword, newPassword, confirmPassword: newPassword } });

    const weak = await change("Clave1234", "colombia2024");
    assert.strictEqual(weak.status, 400);
    assert.match(weak.body.error, /común/);
    assert.match((await change("Clave1234", "politica-segura-1")).body.error, /nombre|correo|usuario/);

    assert.strictEqual((await change("Clave1234", "Barco.Azul.77")).status, 200);
    const t2 = (await login(u.email, "Barco.Azul.77", "10.12.0.1")).body;
    assert.strictEqual(t2.passwordWeak, false);
    assert.strictEqual((await change("Barco.Azul.77", "Rio-Verde-2026", t2.token)).status, 200);
    const t3 = (await login(u.email, "Rio-Verde-2026", "10.12.0.1")).body.token;
    // No se puede volver a una de las últimas 3.
    const reuse = await change("Rio-Verde-2026", "Barco.Azul.77", t3);
    assert.strictEqual(reuse.status, 400);
    assert.match(reuse.body.error, /últimas 3/);
    const [[acc]] = await pool.query("SELECT acce_password_history h FROM accesses WHERE acce_user_id = ?", [u.id]);
    assert.ok(!acc.h.includes("Barco"), "el historial guarda hashes, no texto");

    // Registro con contraseña débil: error en el campo.
    const reg = await call("POST", "/auth/register", { body: {
      firstName: "Nuevo", lastName: "Cliente", email: `nuevo.${uniq}@test.local`, username: `nuevo_${uniq}`,
      password: "12345678", confirmPassword: "12345678", rol: "comprador",
    } });
    assert.strictEqual(reg.status, 400);
    assert.ok(reg.body.fields.password, JSON.stringify(reg.body));
  });

  await t.test("verificación de vendedores: sin aprobar no hay retiro; documentos privados", async () => {
    const v = await mkUser("vendeverif", "vendedor", "ClaveVende123");
    const tk = (await login(v.email, v.password, "10.13.0.1")).body.token;
    const st = await call("GET", "/verification", { token: tk });
    assert.strictEqual(st.body.status, "NONE");
    const blocked = await call("POST", "/wallet/withdrawals", { token: tk, body: { amount: 20000 } });
    assert.strictEqual(blocked.status, 403);
    assert.strictEqual(blocked.body.code, "VERIFICATION_REQUIRED");

    assert.strictEqual((await call("POST", "/verification", { token: tk, body: { fullName: "Vende Prueba", docType: "CC", docNumber: "123456789" } })).status, 400);
    const sent = await call("POST", "/verification", {
      token: tk, body: { fullName: "Vende Verif Prueba", docType: "CC", docNumber: "1.090.123.456", front: PNG_1PX, back: PNG_1PX },
    });
    assert.strictEqual(sent.status, 201, JSON.stringify(sent.body));
    assert.strictEqual(sent.body.verification.docNumber, "1090123456");
    assert.strictEqual((await call("POST", "/verification", { token: tk, body: { fullName: "Vende Verif Prueba", docType: "CC", docNumber: "1090123456", front: PNG_1PX } })).status, 409);
    const pending = await call("POST", "/wallet/withdrawals", { token: tk, body: { amount: 20000 } });
    assert.match(pending.body.error, /revisando/);

    // El archivo en disco está cifrado y no se publica en /uploads.
    const [[row]] = await pool.query("SELECT sver_id, sver_front_file f FROM seller_verifications WHERE sver_user_id = ?", [v.id]);
    const fs = require("fs");
    const { PRIVATE_ROOT } = require("../src/services/verification.service");
    const raw = fs.readFileSync(require("path").join(PRIVATE_ROOT, "verifications", row.f));
    assert.ok(!raw.includes(Buffer.from("PNG")), "cifrado");
    assert.strictEqual((await fetch(`${base.replace("/api", "")}/uploads/verifications/${row.f}`)).status, 404);

    // Solo un admin ve el documento y decide.
    const admin = await mkUser("revisor", "admin", "Clave.Revisor.2026");
    const atk = (await login(admin.email, admin.password, "10.13.0.2")).body.token;
    assert.strictEqual((await fetch(`${base}/admin/verifications/${row.sver_id}/files/front`, { headers: { Authorization: `Bearer ${tk}`, "X-Forwarded-For": "10.13.0.9" } })).status, 403);
    const img = await fetch(`${base}/admin/verifications/${row.sver_id}/files/front`, { headers: { Authorization: `Bearer ${atk}`, "X-Forwarded-For": "10.13.0.2" } });
    assert.strictEqual(img.headers.get("content-type"), "image/png");
    assert.ok(Buffer.from(await img.arrayBuffer()).subarray(1, 4).equals(Buffer.from("PNG")));
    const list = await call("GET", "/admin/verifications", { token: atk });
    assert.ok(list.body.verifications.some((x) => x.id === row.sver_id));

    assert.strictEqual((await call("PATCH", `/admin/verifications/${row.sver_id}`, { token: atk, body: { action: "reject" } })).status, 400);
    const b = sink.messages.length;
    assert.strictEqual((await call("PATCH", `/admin/verifications/${row.sver_id}`, { token: atk, body: { action: "approve" } })).status, 200);
    assert.match((await sink.next(b)).decoded, /verificada/);
    assert.strictEqual((await call("GET", "/verification", { token: tk })).body.status, "APPROVED");
    // Ya no es la verificación lo que frena el retiro (no tiene saldo).
    const after = await call("POST", "/wallet/withdrawals", { token: tk, body: { amount: 20000 } });
    assert.notStrictEqual(after.body.code, "VERIFICATION_REQUIRED");
  });

  await t.test("envío por vendedor: tarifa local/nacional/gratis y abono sin comisión", async () => {
    const payments = require("../src/services/payment.service");
    const { afterPaid } = require("../src/controllers/payment.controller");
    const v = await mkUser("enviador", "vendedor", "ClaveEnvia123");
    await pool.query("UPDATE users SET user_city_dane_code = '05001' WHERE user_id = ?", [v.id]);
    const pid = await productModel.create({ sellerId: v.id, categoryId: catId("ELEC"), name: "Parlante Bluetooth", description: "x", price: 100000, stock: 10, images: [], specifications: [] });
    const vtk = (await login(v.email, v.password, "10.14.0.1")).body.token;
    const btk = (await login(buyer.email, buyer.password, "10.14.0.2")).body.token;

    assert.strictEqual((await call("PUT", "/sales/shipping-settings", { token: vtk, body: { national: -1, local: 0 } })).status, 400);
    const saved = await call("PUT", "/sales/shipping-settings", { token: vtk, body: { national: 15000, local: 5000, freeFrom: 250000 } });
    assert.strictEqual(saved.status, 200);
    assert.strictEqual(saved.body.settings.custom, true);

    await call("DELETE", "/cart", { token: btk });
    for (const it of (await call("GET", "/cart", { token: btk })).body.items || []) await call("DELETE", `/cart/items/${it.id}`, { token: btk });
    assert.strictEqual((await call("PUT", "/cart/items", { token: btk, body: { productId: pid, quantity: 1 } })).status, 200);
    const q = async (cityCode) => (await call("POST", "/payments/shipping-quote", { token: btk, body: { cityCode } })).body;
    const local = await q("05001");
    assert.strictEqual(local.total, 5000);
    assert.strictEqual(local.bySeller[0].rule, "LOCAL");
    assert.strictEqual((await q("11001")).total, 15000);

    // 3 unidades = $300.000 ≥ $250.000 → envío gratis; contraentrega no aplica.
    await call("PUT", "/cart/items", { token: btk, body: { productId: pid, quantity: 3 } });
    assert.strictEqual((await q("11001")).bySeller[0].rule, "FREE");
    const cod = await call("POST", "/payments/checkout", { token: btk, body: { address: "Calle 10 # 5-20", departmentCode: "11", cityCode: "11001", phone: "3001234567", paymentMethod: "contraentrega" } });
    assert.strictEqual(cod.status, 400);
    assert.strictEqual(cod.body.code, "COD_NEEDS_SHIPPING");

    // 1 unidad a Bogotá: $100.000 + $15.000 de envío (nacional).
    await call("PUT", "/cart/items", { token: btk, body: { productId: pid, quantity: 1 } });
    const co = await call("POST", "/payments/checkout", { token: btk, body: { address: "Calle 10 # 5-20", departmentCode: "11", cityCode: "11001", phone: "3001234567", paymentMethod: "online" } });
    assert.strictEqual(co.status, 201, JSON.stringify(co.body));
    assert.strictEqual(co.body.shipping, 15000);
    assert.strictEqual(co.body.total, 115000);

    await afterPaid(await payments.processWompiTransaction({
      id: `tx-${co.body.reference}`, reference: co.body.reference, status: "APPROVED",
      amount_in_cents: co.body.amountInCents, currency: "COP", payment_method_type: "CARD",
    }, "WEBHOOK"));
    const [sales] = await pool.query("SELECT sale_kind k, sale_gross_amount g, sale_commission_amount c, sale_net_amount n, sale_status s FROM seller_sales WHERE sale_order_id = ? ORDER BY sale_id", [co.body.orderId]);
    assert.strictEqual((await call("GET", `/products/${pid}/review-eligibility`, { token: btk })).body.canReview, true, "quien pagó puede opinar");
    const ship = sales.find((x) => x.k === "SHIPPING");
    assert.ok(ship, "se abona el envío al vendedor");
    assert.strictEqual(Number(ship.n), 15000);
    assert.strictEqual(Number(ship.c), 0, "sin comisión");
    const item = sales.find((x) => x.k === "ITEM");
    const [[w]] = await pool.query("SELECT wal_pending_balance p FROM seller_wallets WHERE wal_user_id = ?", [v.id]);
    assert.strictEqual(Number(w.p), Number(item.n) + 15000);

    // Al confirmar la entrega se libera todo, envío incluido.
    assert.strictEqual((await call("POST", `/payments/orders/${co.body.orderId}/delivered`, { token: btk })).status, 200);
    const [[w2]] = await pool.query("SELECT wal_pending_balance p, wal_available_balance a FROM seller_wallets WHERE wal_user_id = ?", [v.id]);
    assert.strictEqual(Number(w2.p), 0);
    assert.strictEqual(Number(w2.a), Number(item.n) + 15000);
    const mov = await call("GET", "/wallet/movements", { token: vtk });
    assert.ok(mov.body.movements.some((m) => m.sale?.kind === "SHIPPING"));
    // Exportar a Excel: la venta y el envío, cada uno en su línea.
    const csvRes = await fetch(`${base}/sales/export.csv`, { headers: { Authorization: `Bearer ${vtk}`, "X-Forwarded-For": "10.14.0.9" } });
    assert.match(csvRes.headers.get("content-disposition"), /attachment; filename="mis-ventas-mgyj_/);
    const csv = await csvRes.text();
    assert.ok(csv.includes("Parlante Bluetooth") && csv.includes("Envío del pedido;;;15000;0;0;15000"), csv.slice(0, 400));
    const csvAjeno = await fetch(`${base}/admin/sales/export.csv`, { headers: { Authorization: `Bearer ${vtk}`, "X-Forwarded-For": "10.14.0.9" } });
    assert.strictEqual(csvAjeno.status, 403, "un vendedor no descarga las ventas de todos");
    const ventas = await call("GET", "/sales/orders", { token: vtk });
    assert.strictEqual(ventas.body.orders.find((o) => Number(o.id) === Number(co.body.orderId)).shippingCharge, 15000);
  });

  await t.test("variantes: talla y color con stock propio, en carrito, pedido y devolución", async () => {
    const payments = require("../src/services/payment.service");
    const v = await mkUser("ropero", "vendedor", "ClaveRopero123");
    const vtk = (await login(v.email, v.password, "10.15.0.1")).body.token;
    const btk = (await login(buyer.email, buyer.password, "10.15.0.2")).body.token;
    const base = { name: "Camiseta básica algodón", description: "Camiseta 100% algodón", price: 40000, category: "ropa", images: [PNG_1PX], specifications: [], location: "Medellín", contentDeclaration: true };

    const repetida = await call("POST", "/products", { token: vtk, body: { ...base, variants: { label1: "Talla", label2: "Color", items: [{ value1: "M", value2: "Rojo", stock: 1 }, { value1: "m", value2: "rojo", stock: 1 }] } } });
    assert.strictEqual(repetida.status, 400);
    assert.match(repetida.body.error, /repetida/);
    const created = await call("POST", "/products", { token: vtk, body: { ...base, variants: { label1: "Talla", label2: "Color", items: [
      { value1: "M", value2: "Rojo", stock: 2 }, { value1: "L", value2: "Rojo", stock: 0 }, { value1: "M", value2: "Azul", stock: 1 },
    ] } } });
    assert.strictEqual(created.status, 201, JSON.stringify(created.body));
    const p = created.body.product;
    assert.strictEqual(p.stock, 3);
    assert.strictEqual(p.hasVariants, true);
    const vid = (v1, v2) => p.variants.items.find((x) => x.value1 === v1 && x.value2 === v2).id;

    for (const it of (await call("GET", "/cart", { token: btk })).body.items || []) await call("DELETE", `/cart/items/${it.id}`, { token: btk });
    const sinTalla = await call("PUT", "/cart/items", { token: btk, body: { productId: p.id, quantity: 1 } });
    assert.strictEqual(sinTalla.status, 400);
    assert.match(sinTalla.body.error, /talla y color/);
    assert.strictEqual((await call("PUT", "/cart/items", { token: btk, body: { productId: p.id, variantId: vid("L", "Rojo"), quantity: 1 } })).status, 409);
    assert.strictEqual((await call("PUT", "/cart/items", { token: btk, body: { productId: p.id, variantId: vid("M", "Rojo"), quantity: 3 } })).status, 409);
    assert.strictEqual((await call("PUT", "/cart/items", { token: btk, body: { productId: p.id, variantId: vid("M", "Rojo"), quantity: 2 } })).status, 200);
    const cart = await call("PUT", "/cart/items", { token: btk, body: { productId: p.id, variantId: vid("M", "Azul"), quantity: 1 } });
    assert.strictEqual(cart.body.items.length, 2, "dos líneas: una por combinación");
    assert.ok(cart.body.items.some((i) => i.variantLabel === "Talla: M · Color: Azul"));

    const co = await call("POST", "/payments/checkout", { token: btk, body: { address: "Calle 10 # 5-20", departmentCode: "05", cityCode: "05001", phone: "3001234567", paymentMethod: "online" } });
    assert.strictEqual(co.status, 201, JSON.stringify(co.body));
    const stocks = async () => Object.fromEntries((await pool.query("SELECT pvar_value1, pvar_value2, pvar_stock FROM product_variants WHERE pvar_prod_id = ?", [p.id]))[0].map((r) => [`${r.pvar_value1}/${r.pvar_value2}`, r.pvar_stock]));
    assert.deepStrictEqual(await stocks(), { "M/Rojo": 0, "L/Rojo": 0, "M/Azul": 0 });
    const [[ps]] = await pool.query("SELECT prod_stock FROM products WHERE prod_id = ?", [p.id]);
    assert.strictEqual(ps.prod_stock, 0);
    const [labels] = await pool.query("SELECT oit_variant_label l FROM order_items WHERE oit_order_id = ? ORDER BY oit_id", [co.body.orderId]);
    assert.deepStrictEqual(labels.map((r) => r.l), ["Talla: M · Color: Rojo", "Talla: M · Color: Azul"]);

    // Pago rechazado: cada combinación recupera sus unidades.
    await payments.processWompiTransaction({ id: `tx-${co.body.reference}`, reference: co.body.reference, status: "DECLINED", amount_in_cents: co.body.amountInCents, currency: "COP" }, "WEBHOOK");
    assert.deepStrictEqual(await stocks(), { "M/Rojo": 2, "L/Rojo": 0, "M/Azul": 1 });

    // Quitar una combinación: queda inactiva y la línea del carrito ya no sirve.
    const edited = await call("PATCH", `/products/${p.id}`, { token: vtk, body: { variants: { label1: "Talla", label2: "Color", items: [{ value1: "M", value2: "Rojo", stock: 5 }] } } });
    assert.strictEqual(edited.status, 200, JSON.stringify(edited.body));
    assert.strictEqual(edited.body.product.stock, 5);
    assert.strictEqual(edited.body.product.variants.items.length, 1);
    const after = (await call("GET", "/cart", { token: btk })).body.items;
    assert.strictEqual(after.find((i) => i.variantLabel.includes("Azul")).available, false);
  });

  await t.test("preguntas públicas: preguntar, responder, sin datos de contacto", async () => {
    const pid = ids["Televisor LG 55 pulgadas"];
    const btk = (await login(buyer.email, buyer.password, "10.16.0.1")).body.token;
    const stk = (await login(seller.email, seller.password, "10.16.0.2")).body.token;
    assert.strictEqual((await call("POST", `/products/${pid}/questions`, { body: { question: "¿Tiene garantía?" } })).status, 401);
    assert.match((await call("POST", `/products/${pid}/questions`, { token: btk, body: { question: "Escríbeme al 300 123 4567" } })).body.error, /teléfonos/);
    assert.match((await call("POST", `/products/${pid}/questions`, { token: btk, body: { question: "mi correo es yo@test.co" } })).body.error, /correos/);
    assert.strictEqual((await call("POST", `/products/${pid}/questions`, { token: stk, body: { question: "¿Me compro a mí mismo?" } })).status, 400);
    const asked = await call("POST", `/products/${pid}/questions`, { token: btk, body: { question: "¿Tiene garantía de fábrica?" } });
    assert.strictEqual(asked.status, 201);
    const qid = asked.body.id;

    // El comprador no puede responder; el vendedor sí, una sola vez.
    assert.strictEqual((await call("POST", `/products/questions/${qid}/answer`, { token: btk, body: { answer: "Sí" } })).status, 403);
    assert.strictEqual((await call("POST", `/products/questions/${qid}/answer`, { token: stk, body: { answer: "Sí, 1 año con LG." } })).status, 200);
    assert.strictEqual((await call("POST", `/products/questions/${qid}/answer`, { token: stk, body: { answer: "Otra" } })).status, 409);

    // Público: se ve sin sesión, con nombre corto de quien preguntó.
    const list = await call("GET", `/products/${pid}/questions`);
    const q = list.body.questions.find((x) => x.id === qid);
    assert.strictEqual(q.answer, "Sí, 1 año con LG.");
    assert.match(q.askedBy, /^cliente [A-Z]\.$/i);
    // Quien preguntó ya no puede borrarla (tiene respuesta); el vendedor sí la oculta.
    assert.strictEqual((await call("DELETE", `/products/questions/${qid}`, { token: btk })).status, 403);
    assert.strictEqual((await call("DELETE", `/products/questions/${qid}`, { token: stk })).status, 200);
    assert.ok(!(await call("GET", `/products/${pid}/questions`)).body.questions.some((x) => x.id === qid));
  });

  await t.test("cancelar antes del envío: anula la venta, devuelve stock y deja la devolución", async () => {
    const payments = require("../src/services/payment.service");
    const { afterPaid } = require("../src/controllers/payment.controller");
    const v = await mkUser("cancelado", "vendedor", "ClaveCancela123");
    const pid = await productModel.create({ sellerId: v.id, categoryId: catId("HOGAR"), name: "Lámpara de mesa", description: "x", price: 80000, stock: 4, images: [], specifications: [] });
    const btk = (await login(buyer.email, buyer.password, "10.17.0.1")).body.token;
    const vtk = (await login(v.email, v.password, "10.17.0.2")).body.token;
    const comprar = async () => {
      for (const it of (await call("GET", "/cart", { token: btk })).body.items || []) await call("DELETE", `/cart/items/${it.id}`, { token: btk });
      await call("PUT", "/cart/items", { token: btk, body: { productId: pid, quantity: 2 } });
      const co = await call("POST", "/payments/checkout", { token: btk, body: { address: "Calle 10 # 5-20", departmentCode: "11", cityCode: "11001", phone: "3001234567", paymentMethod: "online" } });
      assert.strictEqual(co.status, 201, JSON.stringify(co.body));
      await afterPaid(await payments.processWompiTransaction({ id: `tx-${co.body.reference}`, reference: co.body.reference, status: "APPROVED", amount_in_cents: co.body.amountInCents, currency: "COP", payment_method_type: "CARD" }, "WEBHOOK"));
      return co.body;
    };
    const stockOf = async () => (await pool.query("SELECT prod_stock s FROM products WHERE prod_id = ?", [pid]))[0][0].s;

    const o1 = await comprar();
    assert.strictEqual(await stockOf(), 2);
    const [[w1]] = await pool.query("SELECT wal_pending_balance p FROM seller_wallets WHERE wal_user_id = ?", [v.id]);
    assert.ok(Number(w1.p) > 0);
    // Otro usuario no puede cancelarlo.
    assert.strictEqual((await call("POST", `/payments/orders/${o1.orderId}/cancel`, { token: vtk })).status, 404);
    const b = sink.messages.length;
    const cancel = await call("POST", `/payments/orders/${o1.orderId}/cancel`, { token: btk, body: { reason: "Me equivoqué de modelo" } });
    assert.strictEqual(cancel.status, 200, JSON.stringify(cancel.body));
    assert.strictEqual(cancel.body.refund, o1.total);
    assert.strictEqual(await stockOf(), 4, "las unidades vuelven");
    const [[w2]] = await pool.query("SELECT wal_pending_balance p FROM seller_wallets WHERE wal_user_id = ?", [v.id]);
    assert.strictEqual(Number(w2.p), 0, "la venta (y el envío) se anulan");
    await sink.next(b);
    assert.strictEqual((await call("POST", `/payments/orders/${o1.orderId}/cancel`, { token: btk })).status, 409, "no dos veces");
    const mine = (await call("GET", "/payments/orders", { token: btk })).body.orders.find((x) => Number(x.id) === Number(o1.orderId));
    assert.strictEqual(mine.status, "CANCELLED");
    assert.strictEqual(mine.refund.status, "PENDING");

    // El admin hace la devolución y anota el comprobante.
    const admin = await mkUser("devoluciones", "admin", "Clave.Devoluciones.1");
    const atk = (await login(admin.email, admin.password, "10.17.0.3")).body.token;
    const pend = (await call("GET", "/admin/refunds", { token: atk })).body.refunds.find((r) => r.orderId === Number(o1.orderId));
    assert.strictEqual(pend.amount, o1.total);
    assert.strictEqual((await call("PATCH", `/admin/refunds/${pend.id}`, { token: atk, body: { reference: "" } })).status, 400);
    assert.strictEqual((await call("PATCH", `/admin/refunds/${pend.id}`, { token: atk, body: { reference: "TRF-123456" } })).status, 200);
    assert.strictEqual((await call("GET", "/payments/orders", { token: btk })).body.orders.find((x) => Number(x.id) === Number(o1.orderId)).refund.status, "DONE");

    // Ya enviado: no se puede cancelar.
    const o2 = await comprar();
    assert.strictEqual((await call("POST", `/sales/orders/${o2.orderId}/ship`, { token: vtk, body: { carrier: "Servientrega", trackingNumber: "999888" } })).status, 200);
    const tarde = await call("POST", `/payments/orders/${o2.orderId}/cancel`, { token: btk });
    assert.strictEqual(tarde.status, 409);
    assert.match(tarde.body.error, /ya envió/);
  });

  await t.test("cupones: descuento en línea, límites de uso y liberación si el pago falla", async () => {
    const payments = require("../src/services/payment.service");
    const { afterPaid } = require("../src/controllers/payment.controller");
    const admin = await mkUser("cuponero", "admin", "Clave.Cuponero.2026");
    const atk = (await login(admin.email, admin.password, "10.18.0.1")).body.token;
    const btk = (await login(buyer.email, buyer.password, "10.18.0.2")).body.token;
    const v = await mkUser("cupvende", "vendedor", "ClaveCupVende1");
    const pid = await productModel.create({ sellerId: v.id, categoryId: catId("HOGAR"), name: "Silla plegable", description: "x", price: 100000, stock: 10, images: [], specifications: [] });

    assert.strictEqual((await call("POST", "/admin/coupons", { token: atk, body: { code: "x", type: "PERCENT", value: 10 } })).status, 400);
    assert.strictEqual((await call("POST", "/admin/coupons", { token: atk, body: { code: "LANZA20", type: "PERCENT", value: 20, maxDiscount: 15000, minSubtotal: 50000, maxUses: 2 } })).status, 201);
    assert.strictEqual((await call("POST", "/admin/coupons", { token: atk, body: { code: "lanza20", type: "FIXED", value: 5000 } })).status, 409);

    for (const it of (await call("GET", "/cart", { token: btk })).body.items || []) await call("DELETE", `/cart/items/${it.id}`, { token: btk });
    await call("PUT", "/cart/items", { token: btk, body: { productId: pid, quantity: 1 } });
    const prev = await call("POST", "/payments/coupon", { token: btk, body: { code: " lanza20 " } });
    assert.strictEqual(prev.status, 200);
    assert.strictEqual(prev.body.discount, 15000, "20% de 100.000 con tope de 15.000");
    assert.match((await call("POST", "/payments/coupon", { token: btk, body: { code: "NOEXISTE" } })).body.error, /no existe/);

    const body = { address: "Calle 10 # 5-20", departmentCode: "11", cityCode: "11001", phone: "3001234567", couponCode: "LANZA20" };
    assert.strictEqual((await call("POST", "/payments/checkout", { token: btk, body: { ...body, paymentMethod: "contraentrega" } })).status, 400);
    const co = await call("POST", "/payments/checkout", { token: btk, body: { ...body, paymentMethod: "online" } });
    assert.strictEqual(co.status, 201, JSON.stringify(co.body));
    assert.strictEqual(co.body.discount, 15000);
    assert.strictEqual(co.body.amountInCents, (100000 + co.body.shipping - 15000) * 100);
    // Ya lo tiene apartado: no puede usarlo otra vez (1 por persona).
    assert.match((await call("POST", "/payments/coupon", { token: btk, body: { code: "LANZA20" } })).body.error, /Ya usaste/);

    // Pago rechazado: el cupón queda libre de nuevo.
    await payments.processWompiTransaction({ id: `tx-${co.body.reference}`, reference: co.body.reference, status: "DECLINED", amount_in_cents: co.body.amountInCents, currency: "COP" }, "WEBHOOK");
    assert.strictEqual((await call("POST", "/payments/coupon", { token: btk, body: { code: "LANZA20" } })).status, 200);

    // Pago aprobado: el vendedor recibe la venta completa (el descuento lo asume la plataforma).
    const co2 = await call("POST", "/payments/checkout", { token: btk, body: { ...body, paymentMethod: "online" } });
    await afterPaid(await payments.processWompiTransaction({ id: `tx-${co2.body.reference}`, reference: co2.body.reference, status: "APPROVED", amount_in_cents: co2.body.amountInCents, currency: "COP", payment_method_type: "CARD" }, "WEBHOOK"));
    const [[sale]] = await pool.query("SELECT sale_gross_amount g FROM seller_sales WHERE sale_order_id = ? AND sale_kind = 'ITEM'", [co2.body.orderId]);
    assert.strictEqual(Number(sale.g), 100000);
    const [[st]] = await pool.query("SELECT ord_status s FROM orders WHERE ord_id = ?", [co2.body.orderId]);
    assert.strictEqual(st.s, "PAID", "el monto con descuento cuadra con Wompi");
    const list = (await call("GET", "/admin/coupons", { token: atk })).body.coupons.find((c) => c.code === "LANZA20");
    assert.strictEqual(list.used, 1);
    assert.strictEqual(list.discounted, 15000);
    assert.strictEqual((await call("PATCH", `/admin/coupons/${list.id}`, { token: atk, body: { active: false } })).status, 200);
    await call("PUT", "/cart/items", { token: btk, body: { productId: pid, quantity: 1 } });
    assert.match((await call("POST", "/payments/coupon", { token: btk, body: { code: "LANZA20" } })).body.error, /activo/);
  });

  await t.test("registro de acciones del admin: quién, qué y cuándo, sin datos sensibles", async () => {
    const admin = await mkUser("auditor", "admin", "Clave.Auditor.2026");
    const atk = (await login(admin.email, admin.password, "10.19.0.1")).body.token;
    const target = await mkUser("auditado", "comprador", "ClaveAuditado1");
    const r = await call("PATCH", `/admin/users/${target.id}/role`, { token: atk, body: { role: "vendedor", rol: "vendedor", password: "no-debe-guardarse" } });
    assert.ok(r.status < 400, JSON.stringify(r.body));
    // Una acción que falla no se registra.
    assert.strictEqual((await call("PATCH", "/admin/coupons/999999", { token: atk, body: { active: false } })).status, 404);
    // El registro se guarda DESPUÉS de enviar la respuesta: en un servidor de
    // CI lento 200 ms fijos a veces no alcanzaban. Se consulta hasta que
    // aparezca (máx. 5 s) y luego se da un margen para ver que no haya otro.
    const leerMios = async () =>
      (await call("GET", "/admin/audit?limit=20", { token: atk })).body.entries.filter((e) => e.adminId === String(admin.id));
    let mine = [];
    for (const limite = Date.now() + 5000; Date.now() < limite; ) {
      mine = await leerMios();
      if (mine.length > 0) break;
      await new Promise((res) => setTimeout(res, 100));
    }
    await new Promise((res) => setTimeout(res, 300));
    mine = await leerMios();
    assert.strictEqual(mine.length, 1);
    assert.strictEqual(mine[0].accion, "Cambiar rol de usuario");
    assert.strictEqual(mine[0].objetivo, String(target.id));
    assert.ok(!JSON.stringify(mine[0].detalles).includes("no-debe-guardarse"), "la contraseña no se guarda");
    // Un comprador no puede ver el registro.
    const btk = (await login(buyer.email, buyer.password, "10.19.0.2")).body.token;
    assert.strictEqual((await call("GET", "/admin/audit", { token: btk })).status, 403);
  });

  await t.test("categorías del vendedor: las elige él o salen de sus productos", async () => {
    const auto = await call("GET", `/users/${seller.id}/categories`);
    assert.strictEqual(auto.status, 200);
    assert.strictEqual(auto.body.origen, "productos");
    assert.strictEqual(auto.body.categorias[0].id, String(catId("ELEC")), "primero la categoría con más productos");

    const tk = (await login(seller.email, seller.password, "10.30.0.1")).body.token;
    const mias = await call("GET", "/auth/categories", { token: tk });
    assert.deepStrictEqual(mias.body.elegidas, []);
    assert.ok(mias.body.deProductos.length >= 1);

    const otras = cats.filter((c) => c.cate_code !== "ELEC").slice(0, 2).map((c) => c.cate_id);
    const put = await call("PUT", "/auth/categories", { token: tk, body: { categorias: otras } });
    assert.strictEqual(put.status, 200, JSON.stringify(put.body));
    assert.strictEqual(put.body.elegidas.length, otras.length);
    const elegidas = await call("GET", `/users/${seller.id}/categories`);
    assert.strictEqual(elegidas.body.origen, "vendedor");
    assert.deepStrictEqual(elegidas.body.categorias.map((c) => c.id).sort(), otras.map(String).sort());

    assert.strictEqual((await call("PUT", "/auth/categories", { token: tk, body: { categorias: [999999999] } })).status, 400);
    assert.strictEqual((await call("PUT", "/auth/categories", { token: tk, body: { categorias: [1, 2, 3, 4, 5, 6, 7] } })).status, 400);
    assert.strictEqual((await call("PUT", "/auth/categories")).status, 401, "elegir exige sesión");

    // Sin elegidas, vuelve a las de sus productos.
    await call("PUT", "/auth/categories", { token: tk, body: { categorias: [] } });
    assert.strictEqual((await call("GET", `/users/${seller.id}/categories`)).body.origen, "productos");
  });

  await t.test("envío con transportadoras (Envia.com): opciones, elección del comprador y respaldo", async () => {
    const envia = require("../src/services/envia.service");
    const v = await mkUser("cotizador", "vendedor", "ClaveCotiza123");
    await pool.query("UPDATE users SET user_city_dane_code = '54001', user_address = 'Av 32 #16-26' WHERE user_id = ?", [v.id]);
    const pid = await productModel.create({ sellerId: v.id, categoryId: catId("ELEC"), name: "Bafle grande", description: "x", price: 200000, stock: 10, images: [], specifications: [] });
    const vtk = (await login(v.email, v.password, "10.31.0.1")).body.token;
    const btk = (await login(buyer.email, buyer.password, "10.31.0.2")).body.token;

    // Peso y medidas del paquete: validados y guardados.
    assert.strictEqual((await call("PATCH", `/products/${pid}`, { token: vtk, body: { paquete: { weightKg: 2.5, lengthCm: 40 } } })).status, 400);
    assert.strictEqual((await call("PATCH", `/products/${pid}`, { token: vtk, body: { paquete: { weightKg: 2.5, lengthCm: 40, widthCm: 30, heightCm: 25 } } })).status, 200);
    assert.deepStrictEqual((await call("GET", `/products/${pid}`)).body.product.paquete, { weightKg: 2.5, lengthCm: 40, widthCm: 30, heightCm: 25 });

    for (const it of (await call("GET", "/cart", { token: btk })).body.items || []) await call("DELETE", `/cart/items/${it.id}`, { token: btk });
    assert.strictEqual((await call("PUT", "/cart/items", { token: btk, body: { productId: pid, quantity: 1 } })).status, 200);

    // Envia.com simulado: TCC $14.000 y Coordinadora $21.000.
    const realFetch = globalThis.fetch;
    const pedidos = [];
    let enviaCaida = false;
    globalThis.fetch = async (url, init) => {
      if (!String(url).includes("envia.com")) return realFetch(url, init);
      if (enviaCaida) throw new Error("Envia no responde");
      const body = JSON.parse(init.body);
      pedidos.push(body);
      const tarifas = {
        tcc: [{ carrier: "tcc", service: "mensajeria", serviceDescription: "Mensajería", totalPrice: "14000", currency: "COP", deliveryEstimate: "1-2 días" }],
        coordinadora: [{ carrier: "coordinadora", service: "ground", serviceDescription: "Terrestre", totalPrice: 21000, currency: "COP", deliveryEstimate: "2-3 días" }],
      }[body.shipment.carrier];
      return new Response(JSON.stringify(tarifas ? { meta: "rate", data: tarifas } : { meta: "error" }), { status: tarifas ? 200 : 400, headers: { "Content-Type": "application/json" } });
    };
    Object.assign(process.env, { ENVIA_API_KEY: "llave-sandbox-prueba", ENVIA_ENV: "sandbox", ENVIA_CARRIERS: "tcc,coordinadora" });
    envia._cache.clear();
    try {
      const q = async (choices) => (await call("POST", "/payments/shipping-quote", { token: btk, body: { cityCode: "11001", choices } })).body;
      const auto = await q();
      assert.strictEqual(auto.bySeller[0].rule, "CARRIER");
      assert.deepStrictEqual(auto.bySeller[0].options.map((o) => o.carrierName), ["TCC", "Coordinadora"]);
      assert.strictEqual(auto.total, 14000, "por defecto, la más barata");
      assert.strictEqual(pedidos[0].origin.city, "54001000");
      assert.strictEqual(pedidos[0].destination.state, "DC");
      assert.strictEqual(pedidos[0].packages[0].weight, 2.5, "usa el peso del producto");
      const coord = auto.bySeller[0].options.find((o) => o.carrier === "coordinadora").id;
      assert.strictEqual((await q({ [v.id]: coord })).total, 21000);

      // El comprador elige Coordinadora: el precio sale de la cotización del servidor.
      const co = await call("POST", "/payments/checkout", { token: btk, body: {
        address: "Calle 10 # 5-20", departmentCode: "11", cityCode: "11001", phone: "3001234567", paymentMethod: "online",
        shippingChoices: { [v.id]: coord },
      } });
      assert.strictEqual(co.status, 201, JSON.stringify(co.body));
      assert.strictEqual(co.body.shipping, 21000);
      assert.strictEqual(co.body.total, 221000);
      const [[cargo]] = await pool.query("SELECT osc_amount, osc_rule, osc_carrier FROM order_shipping_charges WHERE osc_order_id = ?", [co.body.orderId]);
      assert.deepStrictEqual([Number(cargo.osc_amount), cargo.osc_rule, cargo.osc_carrier], [21000, "CARRIER", "coordinadora"]);
      const payments = require("../src/services/payment.service");
      await payments.processWompiTransaction({
        id: `tx-${co.body.reference}`, reference: co.body.reference, status: "APPROVED",
        amount_in_cents: co.body.amountInCents, currency: "COP", payment_method_type: "CARD",
      }, "WEBHOOK");
      const venta = (await call("GET", "/sales/orders", { token: vtk })).body.orders.find((o) => o.id === co.body.orderId);
      assert.strictEqual(venta.carrierChosen.carrier, "Coordinadora", "el vendedor ve con qué transportadora despachar");

      // Una elección inventada no cambia el precio: se usa la más barata.
      assert.strictEqual((await q({ [v.id]: "gratis:0" })).total, 14000);

      // Si Envia no responde, rige la tarifa fija y se puede comprar igual.
      enviaCaida = true;
      envia._cache.clear();
      const respaldo = await q();
      assert.strictEqual(respaldo.bySeller[0].rule, "NATIONAL");
      assert.deepStrictEqual(respaldo.bySeller[0].options, []);
    } finally {
      globalThis.fetch = realFetch;
      delete process.env.ENVIA_API_KEY; delete process.env.ENVIA_ENV; delete process.env.ENVIA_CARRIERS;
      envia._cache.clear();
    }
  });

  await t.test("WhatsApp: solo con consentimiento y celular válido", async () => {
    const u = await mkUser("whatsapero", "vendedor", "ClaveWhats123");
    const tk = (await login(u.email, u.password, "10.20.0.1")).body.token;
    const st = await call("GET", "/auth/whatsapp", { token: tk });
    assert.strictEqual(st.body.activo, false);
    assert.strictEqual(st.body.disponible, false, "sin llaves de Meta queda apagado");
    // Sin celular en el perfil no se puede activar.
    assert.strictEqual((await call("PUT", "/auth/whatsapp", { token: tk, body: { activo: true } })).status, 400);
    await pool.query("UPDATE users SET user_phone_number = ? WHERE user_id = ?", ["300 765 4321", u.id]);
    const tk2 = (await login(u.email, u.password, "10.20.0.1")).body.token;
    assert.strictEqual((await call("PUT", "/auth/whatsapp", { token: tk2, body: { activo: true } })).body.activo, true);
    const [[row]] = await pool.query("SELECT user_whatsapp_opt_in o, user_whatsapp_opt_in_at f FROM users WHERE user_id = ?", [u.id]);
    assert.strictEqual(Number(row.o), 1);
    assert.ok(row.f, "se guarda cuándo dio el consentimiento");
    assert.strictEqual((await call("GET", "/auth/me", { token: tk2 })).body.user.whatsappAvisos, true);
    assert.strictEqual((await call("PUT", "/auth/whatsapp", { token: tk2, body: { activo: false } })).body.activo, false);
  });
});

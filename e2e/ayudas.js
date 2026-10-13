// Utilidades de las pruebas de navegador.
const { expect } = require("@playwright/test");
const AxeBuilder = require("@axe-core/playwright").default;
const { BASE_URL, CLAVE } = require("./entorno");

let secuencia = 0;
const unico = () => `${Date.now().toString(36)}${(secuencia += 1)}`;

// Cada llamada simula una IP distinta (el servidor confía en X-Forwarded-For
// solo desde esta misma máquina): así las pruebas no chocan con el límite de
// 10 cuentas por hora por conexión, que es una protección real de la tienda.
let ipSeq = 0;
const ipDePrueba = () => { ipSeq += 1; return `10.250.${Math.floor(ipSeq / 250)}.${(ipSeq % 250) + 1}`; };

async function api(ruta, { method = "GET", body, token } = {}) {
  const headers = { "Content-Type": "application/json", "X-Forwarded-For": ipDePrueba() };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE_URL}/api${ruta}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`${method} ${ruta} → ${res.status} ${JSON.stringify(json)}`);
  return json;
}

// Crea una cuenta por la API (más rápido que el formulario) y devuelve su sesión.
async function crearUsuario({ rol = "comprador", email, nombre = "Prueba" } = {}) {
  const id = unico();
  const correo = email || `${rol}.${id}@e2e.test`;
  const r = await api("/auth/register", {
    method: "POST",
    body: {
      firstName: nombre, lastName: "Navegador", documentTypeId: "1", documentNumber: `9${Date.now().toString().slice(-8)}${secuencia}`,
      email: correo, username: `${rol}_${id}`.slice(0, 40), password: CLAVE, confirmPassword: CLAVE,
      rol: rol === "admin" ? "comprador" : rol, telefono: "300 123 4567", departmentCode: "05", cityCode: "05001",
      address: "Calle 10 # 20-30", acceptTerms: true,
    },
  });
  return { email: correo, token: r.token, user: r.user };
}

// Abre el navegador con la sesión iniciada y el aviso de cookies ya respondido.
async function conSesion(page, token) {
  await page.addInitScript((tk) => {
    try {
      if (tk) localStorage.setItem("mgyj_token", tk);
    } catch { /* nada */ }
  }, token || null);
  await aceptarCookies(page);
}

async function aceptarCookies(page) {
  await page.addInitScript(() => {
    // Respuesta al aviso de cookies (versión sin analítica).
    try {
      localStorage.setItem("mgyj_cookie_consent", JSON.stringify({ opcionales: false, version: "2026-10-05", fecha: new Date().toISOString() }));
    } catch { /* nada */ }
  });
}

// Errores de JavaScript o de consola en la página: una prueba los reporta.
function vigilarErrores(page) {
  const errores = [];
  page.on("pageerror", (e) => errores.push(`Error JS: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    const t = m.text();
    // Respuestas esperadas de la API (401 sin sesión, 404 de prueba…) no son fallas de la página.
    if (/Failed to load resource|status of 4\d\d/.test(t)) return;
    errores.push(`Consola: ${t}`);
  });
  return errores;
}

// Accesibilidad (WCAG 2.1 A/AA) con axe: falla si hay problemas graves o críticos.
async function revisarAccesibilidad(page, nombre) {
  const resultado = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .exclude("[aria-labelledby='aviso-cookies-titulo']")
    .analyze();
  const graves = resultado.violations.filter((v) => ["critical", "serious"].includes(v.impact));
  const resumen = graves.map((v) => `• [${v.impact}] ${v.id}: ${v.help} (${v.nodes.length}) → ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`).join("\n");
  expect(graves, `Accesibilidad en ${nombre}:\n${resumen}`).toEqual([]);
}

// El administrador de las pruebas: quien se registra con INITIAL_ADMIN_EMAIL.
let adminCache = null;
async function obtenerAdmin() {
  if (adminCache) return adminCache;
  const { ADMIN_EMAIL } = require("./entorno");
  try {
    const r = await api("/auth/login", { method: "POST", body: { email: ADMIN_EMAIL, password: CLAVE } });
    adminCache = { email: ADMIN_EMAIL, token: r.token, user: r.user };
  } catch {
    adminCache = await crearUsuario({ email: ADMIN_EMAIL, nombre: "Admin" });
  }
  return adminCache;
}

module.exports = { obtenerAdmin, api, crearUsuario, conSesion, aceptarCookies, vigilarErrores, revisarAccesibilidad, unico };

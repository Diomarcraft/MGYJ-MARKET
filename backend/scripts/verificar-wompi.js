// Comprueba que las llaves de Wompi estén bien copiadas, SIN cobrar nada
// (solo consultas de lectura a la API de Wompi).
//
//   node scripts/verificar-wompi.js                 → revisa backend/.env
//   node scripts/verificar-wompi.js .env.produccion → revisa otro archivo
//
// En el servidor (Docker):  sudo docker compose exec app node scripts/verificar-wompi.js
const path = require("path");
const archivo = process.argv[2];
if (archivo) require("dotenv").config({ path: path.resolve(archivo), override: true });
else require("dotenv").config({ path: path.join(__dirname, "../.env") });

const env = process.env;
const ENV = (env.WOMPI_ENV || "sandbox").toLowerCase() === "production" ? "production" : "sandbox";
const API = ENV === "production" ? "https://production.wompi.co/v1" : "https://sandbox.wompi.co/v1";
const pref = ENV === "production" ? "prod" : "test";
const ok = (m) => console.log("  ✅", m);
const mal = (m) => { console.log("  ❌", m); fallas += 1; };
let fallas = 0;

const limpio = (k) => {
  const v = env[k] || "";
  if (v !== v.trim()) mal(`${k} tiene espacios al inicio o al final: bórralos.`);
  return v.trim();
};

(async () => {
  console.log(`Wompi · ambiente: ${ENV}${archivo ? ` · archivo: ${archivo}` : ""}\n`);
  const pub = limpio("WOMPI_PUBLIC_KEY");
  const prv = limpio("WOMPI_PRIVATE_KEY");
  const integ = limpio("WOMPI_INTEGRITY_SECRET");
  const events = limpio("WOMPI_EVENTS_SECRET");

  console.log("Formato:");
  const forma = (v, p, k) => (new RegExp(`^${p}_[A-Za-z0-9]{20,}$`).test(v) ? ok(`${k} tiene el formato ${p}_…`) : mal(`${k} debe empezar por "${p}_" y no tener espacios (tiene ${v.length} caracteres).`));
  forma(pub, `pub_${pref}`, "WOMPI_PUBLIC_KEY");
  forma(prv, `prv_${pref}`, "WOMPI_PRIVATE_KEY");
  forma(integ, `${pref}_integrity`, "WOMPI_INTEGRITY_SECRET");
  forma(events, `${pref}_events`, "WOMPI_EVENTS_SECRET");

  console.log("\nCon la API de Wompi (solo lectura, no cobra):");
  try {
    const r = await fetch(`${API}/merchants/${encodeURIComponent(pub)}`);
    const j = await r.json().catch(() => ({}));
    if (r.ok) ok(`Llave pública válida → comercio "${j.data?.name}"${j.data?.active === false ? " (⚠️ el comercio aparece INACTIVO)" : ""}`);
    else mal(`Llave pública rechazada (${r.status}): revisa que esté copiada completa.`);
  } catch (e) {
    mal(`No se pudo contactar a Wompi: ${e.message}`);
  }
  try {
    const r = await fetch(`${API}/transactions?reference=mgyj-verificacion-llaves`, { headers: { Authorization: `Bearer ${prv}` } });
    if (r.ok) ok("Llave privada válida (consulta de transacciones aceptada)");
    else mal(`Llave privada rechazada (${r.status}).`);
  } catch (e) {
    mal(`No se pudo contactar a Wompi: ${e.message}`);
  }
  console.log("  ℹ️  Los secretos de integridad y de eventos no se pueden comprobar sin una transacción:");
  console.log("     se confirman con la primera compra (si el pago no abre, revisa el de integridad;");
  console.log("     si el pedido queda pendiente tras pagar, revisa el de eventos).");

  console.log(fallas ? `\n❌ ${fallas} problema(s). Corrígelos y vuelve a ejecutar.` : "\n✅ Llaves pública y privada correctas.");
  process.exit(fallas ? 1 : 0);
})();

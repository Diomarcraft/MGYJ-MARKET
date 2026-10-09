const test = require("node:test");
const assert = require("node:assert");
const seo = require("../src/utils/seo");
const { cspDirectives } = require("../src/config/security");

const HTML = `<html><head><title>MGYJ MARKET</title>
<meta name="description" content="genérica" />
<meta name="robots" content="noindex, nofollow" /></head><body></body></html>`;

test("SEO: la descripción del producto queda y el noindex se quita", () => {
  const out = seo.injectMeta(HTML, { title: "iPhone 15", description: "Del producto", url: "https://x.co/producto/1", image: "https://x.co/a.jpg" });
  assert.deepStrictEqual(out.match(/name="description" content="[^"]*"/g), ['name="description" content="Del producto"']);
  assert.ok(!/robots/.test(out));
  assert.match(out, /og:image" content="https:\/\/x.co\/a.jpg"/);
  assert.match(out, /<link rel="canonical" href="https:\/\/x.co\/producto\/1"/);
  // Texto con HTML se escapa.
  assert.ok(!seo.injectMeta(HTML, { title: "<script>alert(1)</script>" }).includes("<script>alert"));
});

test("CSP: solo scripts propios; Sentry y Plausible únicamente si están configurados", () => {
  const base = cspDirectives({});
  assert.deepStrictEqual(base.scriptSrc, ["'self'"]);
  assert.deepStrictEqual(base.frameAncestors, ["'none'"]);
  assert.ok(!base.upgradeInsecureRequests);
  const full = cspDirectives({ SENTRY_DSN: "https://abc@o1.ingest.sentry.io/2", PLAUSIBLE_DOMAIN: "mgyj.co", FRONTEND_URL: "https://mgyj.co" });
  assert.ok(full.connectSrc.includes("https://o1.ingest.sentry.io"));
  assert.ok(full.scriptSrc.includes("https://plausible.io"));
  assert.deepStrictEqual(full.upgradeInsecureRequests, []);
});

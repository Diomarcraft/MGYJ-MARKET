// Reporte para GitHub Actions: cada prueba que falla se imprime como
// anotación (::error) y aparece en la pestaña Checks del PR, sin abrir el
// registro completo. Se usa junto al reporte normal (ver "test:db:ci").
import path from "node:path";

const limpiar = (t) => String(t).replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");

export default async function* reporteGithub(source) {
  for await (const ev of source) {
    if (ev.type !== "test:fail") continue;
    const { name, file, line, details } = ev.data;
    if (details?.type === "suite") continue; // la falla se reporta en la prueba hija
    const err = details?.error;
    const causa = err?.cause ?? err;
    const mensaje = [causa?.message ?? String(causa), causa?.stack?.split("\n").slice(1, 4).join("\n")].filter(Boolean).join("\n");
    const raiz = process.env.GITHUB_WORKSPACE || process.cwd();
    const archivo = file ? path.relative(raiz, file.replace(/^file:\/\//, "")) : "";
    yield `::error file=${archivo},line=${line ?? 1},title=${limpiar(name)}::${limpiar(mensaje).slice(0, 3000)}\n`;
  }
}

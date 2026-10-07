import { ArrowLeft, FileText } from "lucide-react";
import { useEffect } from "react";
import { DOCUMENTOS, documentoPorSlug } from "../legal/documentos";
import { FECHA_DOCUMENTOS } from "../legal/negocio";
import { PiePagina } from "./PiePagina";

const NOMBRE_CORTO: Record<string, string> = {
  terminos: "Términos",
  privacidad: "Privacidad",
  reembolsos: "Reembolsos",
  cookies: "Cookies",
};

interface PaginaLegalProps {
  slug: string;
  onNavigate: (view: string) => void;
}

// Página de un documento legal (privacidad, términos, cookies,
// reembolsos). Se abre desde el pie de página, el registro o una URL
// directa: /privacidad, /terminos, /cookies, /reembolsos.
export function PaginaLegal({ slug, onNavigate }: PaginaLegalProps) {
  const doc = documentoPorSlug(slug) ?? DOCUMENTOS[0];

  useEffect(() => {
    document.title = `${doc.titulo} · MGYJ MARKET`;
    return () => { document.title = "MGYJ MARKET"; };
  }, [doc.titulo]);

  return (
    <div className="size-full bg-background overflow-auto">
      <main id="contenido" className="max-w-3xl mx-auto px-4 py-8">
        <div className="flex items-center gap-4 mb-6">
          <button
            onClick={() => onNavigate("catalogo")}
            className="p-2 hover:bg-muted rounded-lg transition-colors"
            aria-label="Volver al catálogo"
          >
            <ArrowLeft className="w-6 h-6" aria-hidden="true" />
          </button>
          <div>
            <h1 className="text-foreground">{doc.titulo}</h1>
            <p className="text-sm text-muted-foreground">Última actualización: {FECHA_DOCUMENTOS}</p>
          </div>
        </div>

        {/* Otros documentos */}
        <nav aria-label="Documentos legales" className="flex flex-wrap gap-2 mb-6">
          {DOCUMENTOS.map((d) => (
            <button
              key={d.slug}
              onClick={() => onNavigate(`legal-${d.slug}`)}
              aria-current={d.slug === doc.slug ? "page" : undefined}
              className={`flex items-center gap-1.5 px-4 py-1.5 rounded-full text-sm font-medium transition-all ${
                d.slug === doc.slug ? "bg-[#1a2e5a] text-white shadow-md" : "bg-muted hover:bg-accent"
              }`}
            >
              <FileText className="w-4 h-4" aria-hidden="true" />
              {NOMBRE_CORTO[d.slug]}
            </button>
          ))}
        </nav>

        <article className="bg-white rounded-2xl shadow-sm border border-border p-6 sm:p-8">
          <p className="text-muted-foreground mb-6">{doc.resumen}</p>
          {doc.secciones.map((sec) => (
            <section key={sec.titulo} className="mb-6 last:mb-0">
              <h2 className="text-lg font-semibold text-foreground mb-2">{sec.titulo}</h2>
              {sec.parrafos?.map((p, i) => (
                <p key={i} className="text-sm text-foreground leading-relaxed mb-2">{p}</p>
              ))}
              {sec.lista && (
                <ul className="list-disc pl-5 space-y-1.5">
                  {sec.lista.map((item, i) => (
                    <li key={i} className="text-sm text-foreground leading-relaxed">{item}</li>
                  ))}
                </ul>
              )}
            </section>
          ))}
        </article>
      </main>
      <PiePagina onNavigate={onNavigate} />
    </div>
  );
}

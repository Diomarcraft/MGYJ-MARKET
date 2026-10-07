import { ChevronLeft, ChevronRight } from "lucide-react";

interface PaginacionProps {
  page: number;
  totalPages: number;
  onChange: (page: number) => void;
}

// Paginación del catálogo (mismos estilos de los botones de categoría).
export function Paginacion({ page, totalPages, onChange }: PaginacionProps) {
  if (totalPages <= 1) return null;

  // Números visibles: primera, última y las cercanas a la actual.
  const pages: (number | "…")[] = [];
  for (let p = 1; p <= totalPages; p++) {
    if (p === 1 || p === totalPages || Math.abs(p - page) <= 1) pages.push(p);
    else if (pages[pages.length - 1] !== "…") pages.push("…");
  }

  const go = (p: number) => {
    if (p < 1 || p > totalPages || p === page) return;
    onChange(p);
  };

  return (
    <nav className="flex items-center justify-center gap-2 mt-8" aria-label="Paginación del catálogo">
      <button
        onClick={() => go(page - 1)}
        disabled={page <= 1}
        className="flex items-center gap-1 px-3 py-1.5 rounded-full text-sm font-medium bg-muted hover:bg-accent transition-all disabled:opacity-40 disabled:cursor-not-allowed"
      >
        <ChevronLeft className="w-4 h-4" />
        <span className="hidden sm:inline">Anterior</span>
      </button>
      {pages.map((p, i) =>
        p === "…" ? (
          <span key={`gap-${i}`} className="px-1 text-sm text-muted-foreground">…</span>
        ) : (
          <button
            key={p}
            onClick={() => go(p)}
            aria-current={p === page ? "page" : undefined}
            className={`min-w-[2.25rem] px-3 py-1.5 rounded-full text-sm font-medium transition-all ${
              p === page ? "bg-[#1a2e5a] text-white shadow-md" : "bg-muted hover:bg-accent"
            }`}
          >
            {p}
          </button>
        )
      )}
      <button
        onClick={() => go(page + 1)}
        disabled={page >= totalPages}
        className="flex items-center gap-1 px-3 py-1.5 rounded-full text-sm font-medium bg-muted hover:bg-accent transition-all disabled:opacity-40 disabled:cursor-not-allowed"
      >
        <span className="hidden sm:inline">Siguiente</span>
        <ChevronRight className="w-4 h-4" />
      </button>
    </nav>
  );
}

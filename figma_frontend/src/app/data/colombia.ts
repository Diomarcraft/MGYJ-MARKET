import { useEffect, useState } from "react";
import { api } from "../../lib/api";

// Departamentos y municipios de Colombia (DIVIPOLA del DANE). Los entrega
// el backend (GET /api/catalogs/colombia) y se piden una sola vez por
// sesión del navegador.
export interface Municipio { code: string; name: string }
export interface Departamento { code: string; name: string; cities: Municipio[] }

let cache: Departamento[] | null = null;
let pending: Promise<Departamento[]> | null = null;

function load(): Promise<Departamento[]> {
  if (cache) return Promise.resolve(cache);
  if (!pending) {
    pending = api.get<{ departments: Departamento[] }>("/catalogs/colombia")
      .then((d) => (cache = d.departments))
      .finally(() => { pending = null; });
  }
  return pending;
}

export function useColombia() {
  const [departamentos, setDepartamentos] = useState<Departamento[]>(cache ?? []);
  const [error, setError] = useState(false);
  useEffect(() => {
    if (cache) return;
    let cancelled = false;
    load().then((d) => { if (!cancelled) setDepartamentos(d); }).catch(() => { if (!cancelled) setError(true); });
    return () => { cancelled = true; };
  }, []);
  const municipiosDe = (departmentCode: string) => departamentos.find((d) => d.code === departmentCode)?.cities ?? [];
  return { departamentos, municipiosDe, cargando: !departamentos.length && !error, error };
}

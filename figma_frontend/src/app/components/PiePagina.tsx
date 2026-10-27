import { NEGOCIO, dato } from "../legal/negocio";
import { abrirPreferenciasCookies } from "./AvisoCookies";
import mgyjLogo from "@/imports/logo-mgyj.png";

interface PiePaginaProps {
  onNavigate: (view: string) => void;
}

// Pie de página: datos del negocio y enlaces a los documentos legales.
export function PiePagina({ onNavigate }: PiePaginaProps) {
  const link = "text-sm text-white/85 hover:text-white underline-offset-2 hover:underline text-left";
  return (
    <footer className="mt-12 bg-gradient-to-r from-[#1a2e5a] to-[#2d7a3a] text-white">
      <div className="max-w-7xl mx-auto px-4 py-8 grid gap-6 sm:grid-cols-3">
        <div>
          <div className="inline-block bg-white rounded-xl px-3 py-2 mb-3 shadow-sm">
            <img src={mgyjLogo} alt={NEGOCIO.nombreComercial} className="h-14 w-auto" />
          </div>
          <p className="font-semibold mb-2">{NEGOCIO.nombreComercial}</p>
          {dato("razonSocial") && <p className="text-sm text-white/85">{dato("razonSocial")}</p>}
          {dato("nit") && <p className="text-sm text-white/85">NIT {dato("nit")}</p>}
          {dato("direccion") && <p className="text-sm text-white/85">{dato("direccion")}</p>}
          {dato("ciudad") && <p className="text-sm text-white/85">{dato("ciudad")}</p>}
        </div>
        <div>
          <p className="font-semibold mb-2">Contacto</p>
          <p className="text-sm text-white/85">
            <a href={`mailto:${NEGOCIO.correo}`} className="hover:underline">{NEGOCIO.correo}</a>
          </p>
          {dato("telefono") && <p className="text-sm text-white/85">{dato("telefono")}</p>}
          {dato("horarioAtencion") && <p className="text-sm text-white/85">{dato("horarioAtencion")}</p>}
          <p className="text-sm text-white/85 mt-2">
            Quejas y reclamos: desde "Mis compras" o al correo. También ante la{" "}
            <a href="https://www.sic.gov.co" target="_blank" rel="noopener noreferrer" className="underline">
              Superintendencia de Industria y Comercio
            </a>.
          </p>
        </div>
        <nav aria-label="Información legal">
          <p className="font-semibold mb-2">Legal</p>
          <ul className="space-y-1">
            <li><button className={link} onClick={() => onNavigate("legal-terminos")}>Términos y condiciones</button></li>
            <li><button className={link} onClick={() => onNavigate("legal-privacidad")}>Política de privacidad</button></li>
            <li><button className={link} onClick={() => onNavigate("legal-reembolsos")}>Reembolsos y devoluciones</button></li>
            <li><button className={link} onClick={() => onNavigate("legal-cookies")}>Política de cookies</button></li>
            <li><button className={link} onClick={abrirPreferenciasCookies}>Preferencias de cookies</button></li>
          </ul>
        </nav>
      </div>
      <p className="text-center text-xs text-white/75 pb-6">
        © {new Date().getFullYear()} {NEGOCIO.nombreComercial}. Pagos procesados por Wompi. Cada producto es vendido y garantizado por su vendedor.
      </p>
    </footer>
  );
}

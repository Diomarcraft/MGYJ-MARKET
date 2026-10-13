import { ANALITICA_ACTIVA } from "../../lib/analitica";
import { NEGOCIO, FECHA_DOCUMENTOS, dato } from "./negocio";

// ============================================================
// Documentos legales de MGYJ MARKET. Describen lo que la plataforma
// HACE REALMENTE (pagos por Wompi, contraentrega, billetera de
// vendedores, reclamos, datos que se recogen…). Si cambia el
// funcionamiento, actualiza el texto y la fecha en negocio.ts.
//
// Recomendación: haz revisar estos textos por un abogado antes de
// publicar; son una base completa, no asesoría legal.
// ============================================================

export interface SeccionLegal {
  titulo: string;
  parrafos?: string[];
  lista?: string[];
}

export interface DocumentoLegal {
  slug: "privacidad" | "terminos" | "cookies" | "reembolsos";
  titulo: string;
  resumen: string;
  secciones: SeccionLegal[];
}

const N = NEGOCIO;
// Solo con los datos ya completados (ver negocio.ts).
const responsable = [
  dato("razonSocial") ? `${dato("razonSocial")} (nombre comercial ${N.nombreComercial})` : N.nombreComercial,
  dato("nit") && `identificado con NIT ${dato("nit")}`,
  dato("direccion") && `con domicilio en ${dato("direccion")}${dato("ciudad") ? `, ${dato("ciudad")}` : ""}`,
].filter(Boolean).join(", ") + `. Correo: ${N.correo}.${dato("telefono") ? ` Teléfono: ${dato("telefono")}.` : ""}`;

export const DOCUMENTOS: DocumentoLegal[] = [
  {
    slug: "privacidad",
    titulo: "Política de privacidad y tratamiento de datos personales",
    resumen: "Qué datos recogemos, para qué los usamos, con quién los compartimos y cómo ejercer tus derechos.",
    secciones: [
      {
        titulo: "1. Responsable del tratamiento",
        parrafos: [
          responsable,
          "Esta política se rige por la Ley 1581 de 2012, el Decreto 1377 de 2013 (incorporado en el Decreto 1074 de 2015) y demás normas colombianas de protección de datos personales.",
        ],
      },
      {
        titulo: "2. Datos que recogemos",
        parrafos: ["Solo pedimos los datos necesarios para que la plataforma funcione:"],
        lista: [
          "Registro: nombres, apellidos, tipo y número de documento, correo electrónico, nombre de usuario y contraseña (se guarda cifrada con bcrypt, nunca en texto plano). Opcionales: teléfono, sexo, género y foto de perfil.",
          "Vendedores que son empresa: nombre de la empresa y NIT.",
          "Vendedores que retiran dinero: banco o billetera (Nequi/Daviplata), tipo y número de cuenta (cifrado con AES-256), nombre y documento del titular.",
          "Compras: productos, dirección y ciudad de entrega, método de pago y estado del pago. Los datos de tu tarjeta, Nequi o PSE los digitas solo en la página de Wompi: nunca pasan por nuestros servidores.",
          "Uso de la plataforma: mensajes del chat, reseñas, calificaciones, reclamos, notificaciones y los productos que guardas en favoritos.",
          "Seguridad: dirección IP y fecha de los intentos de inicio de sesión (se conservan 90 días para proteger tu cuenta contra accesos indebidos).",
        ],
      },
      {
        titulo: "3. Para qué usamos tus datos",
        lista: [
          "Crear y administrar tu cuenta e identificarte al iniciar sesión.",
          "Publicar productos, procesar compras, coordinar entregas y gestionar devoluciones y reclamos.",
          "Calcular comisiones y pagar a los vendedores sus ventas (billetera y retiros).",
          "Enviarte correos necesarios del servicio (por ejemplo, recuperar tu contraseña) y notificaciones dentro de la plataforma.",
          "Prevenir fraudes y proteger la seguridad de las cuentas.",
          "Cumplir obligaciones legales, contables y tributarias.",
        ],
        parrafos: ["No vendemos tus datos ni los usamos para publicidad de terceros. No hacemos perfiles automáticos para decisiones que te afecten."],
      },
      {
        titulo: "4. Autorización",
        parrafos: [
          "Al crear tu cuenta marcas la casilla de aceptación: esa es tu autorización previa, expresa e informada. Guardamos la fecha, la versión del documento aceptado y la dirección IP como prueba de la autorización.",
          "No es obligatorio responder preguntas sobre datos sensibles. Sexo y género son opcionales.",
        ],
      },
      {
        titulo: "5. Con quién compartimos datos",
        parrafos: ["Solo con quien es necesario para prestar el servicio:"],
        lista: [
          "Wompi (Bancolombia S.A.): procesa los pagos de los compradores y, si está activo, los desembolsos a vendedores. Recibe los datos de la transacción.",
          "Google (servicio de correo Gmail): envía los correos del sistema, como el de recuperación de contraseña. Recibe tu correo electrónico y el contenido del mensaje.",
          "El vendedor de tu compra: recibe tu nombre, dirección y ciudad de entrega para enviarte el pedido. El comprador ve el nombre comercial del vendedor.",
          "El proveedor de hosting donde funciona la plataforma.",
          "Autoridades, cuando una ley o una orden judicial lo exija.",
        ],
      },
      {
        titulo: "6. Tus derechos",
        parrafos: ["Como titular puedes, en cualquier momento y de forma gratuita:"],
        lista: [
          "Conocer, actualizar y rectificar tus datos (muchos los puedes cambiar tú mismo en Mi perfil).",
          "Pedir prueba de la autorización que nos diste.",
          "Saber qué uso le hemos dado a tus datos.",
          "Revocar la autorización y pedir que borremos tus datos, salvo que debamos conservarlos por una obligación legal o contractual (por ejemplo, registros contables de compras).",
          "Presentar quejas ante la Superintendencia de Industria y Comercio (SIC).",
        ],
      },
      {
        titulo: "7. Cómo ejercer tus derechos",
        parrafos: [
          `Escribe a ${N.correoDatos} indicando tu nombre, documento, correo de la cuenta y tu solicitud. Respondemos consultas en máximo 10 días hábiles y reclamos en máximo 15 días hábiles, según la Ley 1581 de 2012.`,
        ],
      },
      {
        titulo: "8. Seguridad y conservación",
        parrafos: [
          "Usamos contraseñas cifradas, cifrado de cuentas bancarias, sesiones que se cierran al cambiar la contraseña, protección contra intentos de acceso repetidos y conexión segura (HTTPS) en producción.",
          "Conservamos los datos mientras tengas una cuenta activa y luego durante el tiempo que exijan las normas contables y tributarias. Los registros de intentos de inicio de sesión se borran a los 90 días.",
        ],
      },
      {
        titulo: "9. Menores de edad",
        parrafos: ["La plataforma está dirigida a personas mayores de 18 años. No recogemos a sabiendas datos de menores de edad."],
      },
      {
        titulo: "10. Cambios a esta política",
        parrafos: [`Última actualización: ${FECHA_DOCUMENTOS}. Si la cambiamos de forma importante, te avisaremos dentro de la plataforma.`],
      },
    ],
  },
  {
    slug: "terminos",
    titulo: "Términos y condiciones de uso",
    resumen: "Reglas para comprar, vender y usar MGYJ MARKET.",
    secciones: [
      {
        titulo: "1. Quiénes somos",
        parrafos: [
          responsable,
          `${N.nombreComercial} es una plataforma de comercio electrónico que conecta a vendedores independientes y empresas con compradores en Colombia (portal de contacto en los términos del artículo 53 de la Ley 1480 de 2011). Cada producto lo vende su vendedor, que es responsable de él.`,
        ],
      },
      {
        titulo: "2. Cuentas",
        lista: [
          "Debes ser mayor de 18 años y dar información veraz.",
          "Eres responsable de tu contraseña y de lo que se haga con tu cuenta. Si cambias o recuperas la contraseña, se cierran todas tus sesiones.",
          "Podemos suspender cuentas que incumplan estos términos, cometan fraude o publiquen contenido ilegal.",
        ],
      },
      {
        titulo: "3. Publicar productos (vendedores)",
        lista: [
          "Solo puedes publicar productos que tengas derecho a vender, con fotos e información propias o con autorización de su autor.",
          "La descripción, el precio, las especificaciones y la disponibilidad deben ser veraces y no engañosas (Ley 1480 de 2011). No se permiten afirmaciones sin respaldo.",
          "Están prohibidos los productos ilegales, falsificados, robados o que requieran permisos que no tengas.",
          "Al publicar declaras lo anterior; guardamos esa declaración. Podemos retirar publicaciones que lo incumplan o que reciban reclamos justificados de derechos de autor.",
        ],
      },
      {
        titulo: "4. Precios, pagos y comisión",
        lista: [
          "Los precios están en pesos colombianos (COP). El envío tiene un valor fijo que se muestra antes de pagar.",
          "Pago en línea: se procesa con Wompi (tarjeta, Nequi, PSE y otros medios). MGYJ MARKET no guarda los datos de tu medio de pago.",
          "Pago contraentrega: pagas el envío en línea y el valor de los productos en efectivo al recibir.",
          "MGYJ MARKET cobra al vendedor una comisión por cada venta. El porcentaje vigente se muestra en la billetera del vendedor; en las ventas contraentrega se descuenta de su saldo al confirmarse la entrega.",
        ],
      },
      {
        titulo: "5. Dinero de los vendedores",
        lista: [
          "El valor de cada venta en línea (menos la comisión) queda en la billetera del vendedor como saldo pendiente y pasa a disponible cuando el comprador confirma la entrega o, si nadie la confirma, a los 7 días, salvo que haya un reclamo abierto.",
          "Los retiros tienen un monto mínimo y un tiempo de espera entre uno y otro, que se muestran en la billetera.",
        ],
      },
      {
        titulo: "6. Entregas, garantías y devoluciones",
        parrafos: ["Las reglas de retracto, reclamos, garantías y reembolsos están en la Política de reembolsos y devoluciones, que hace parte de estos términos."],
      },
      {
        titulo: "7. Reseñas y conducta",
        lista: [
          "Solo puede reseñar un producto quien lo compró. Las reseñas deben ser honestas y respetuosas.",
          "Está prohibido publicar reseñas falsas, pagadas, ofensivas o con datos personales de terceros. Cualquier usuario puede reportarlas y podemos retirarlas.",
          "El chat es para coordinar compras: no está permitido el acoso, el spam ni pedir pagos por fuera de la plataforma.",
        ],
      },
      {
        titulo: "8. Propiedad intelectual",
        parrafos: [
          `La marca, el logo y el diseño de ${N.nombreComercial} son de su titular. Las fotos y textos de cada publicación son responsabilidad de quien los publica. Si crees que un contenido infringe tus derechos de autor, escríbenos a ${N.correo} con el enlace y la prueba de tu titularidad, y lo revisaremos.`,
        ],
      },
      {
        titulo: "9. Responsabilidad",
        parrafos: [
          `${N.nombreComercial} pone a disposición la plataforma, procesa los pagos a través de Wompi y media en los reclamos. Cada vendedor responde por la calidad, la garantía y la entrega de sus productos, sin perjuicio de los derechos que la ley te reconoce como consumidor.`,
        ],
      },
      {
        titulo: "10. Ley aplicable y quejas",
        parrafos: [
          "Estos términos se rigen por las leyes de Colombia, en especial la Ley 1480 de 2011 (Estatuto del Consumidor) y la Ley 527 de 1999 (comercio electrónico).",
          `Puedes presentar peticiones, quejas o reclamos a ${N.correo} o desde "Mis compras". También puedes acudir a la Superintendencia de Industria y Comercio (www.sic.gov.co).`,
          `Última actualización: ${FECHA_DOCUMENTOS}.`,
        ],
      },
    ],
  },
  {
    slug: "reembolsos",
    titulo: "Política de reembolsos, devoluciones y garantías",
    resumen: "Cómo funcionan el derecho de retracto, los reclamos, las garantías y los reembolsos.",
    secciones: [
      {
        titulo: "1. Derecho de retracto (5 días hábiles)",
        parrafos: [
          "Por ser una compra a distancia, puedes retractarte dentro de los 5 días hábiles siguientes a la entrega del producto (artículo 47 de la Ley 1480 de 2011). El producto debe devolverse en el mismo estado en que lo recibiste. Los costos de transporte de la devolución corren por tu cuenta, como indica la ley.",
          "El retracto no aplica a productos perecederos, de uso personal (por higiene), hechos a la medida, ni a los demás casos que excluye la ley.",
          "El reembolso se hace en máximo 30 días calendario desde que ejerces el retracto, por el mismo medio de pago cuando sea posible.",
        ],
      },
      {
        titulo: "2. Reclamos por problemas con tu pedido",
        lista: [
          "Desde \"Mis compras\" puedes abrir un reclamo si el producto no llegó, llegó dañado o incompleto, o no es lo que decía la publicación.",
          "Puedes abrirlo mientras no hayas confirmado la entrega. Mientras el reclamo está abierto, el dinero de esa venta queda retenido y no se le entrega al vendedor.",
          "Un administrador revisa el caso (puede pedirte fotos o pruebas por el chat) y decide a favor del comprador (reembolso) o del vendedor. Te avisamos por notificación.",
          "Si se resuelve a tu favor, el reembolso se hace por el mismo medio de pago o por transferencia, y verás el comprobante en el reclamo.",
        ],
      },
      {
        titulo: "3. Compras contraentrega",
        parrafos: [
          "En contraentrega pagas en línea solo el envío y el valor de los productos en efectivo al recibir. Si hay un problema, abre el reclamo antes de confirmar la entrega. Si se resuelve a tu favor, el vendedor debe devolverte lo que pagaste en efectivo y la venta queda anulada.",
        ],
      },
      {
        titulo: "4. Reversión del pago",
        parrafos: [
          "Si pagaste con tarjeta u otro medio electrónico y fuiste víctima de fraude, la operación no fue solicitada, el producto no se recibió o no corresponde a lo pedido o es defectuoso, puedes pedir la reversión del pago dentro de los 5 días hábiles siguientes a que lo conozcas o recibas el producto (artículo 51 de la Ley 1480 de 2011 y Decreto 587 de 2016). Escríbenos y avisa también al emisor de tu medio de pago.",
        ],
      },
      {
        titulo: "5. Garantía legal",
        parrafos: [
          "Todos los productos tienen la garantía legal de calidad, idoneidad y seguridad (artículo 7 de la Ley 1480 de 2011). El responsable de la garantía es el vendedor. Si el producto falla, repórtalo por el chat al vendedor o abre un reclamo; si no hay respuesta, te ayudamos a gestionarlo.",
        ],
      },
      {
        titulo: "6. Valor del envío",
        parrafos: [
          "Si el reclamo se resuelve a tu favor porque el producto no llegó o no correspondía, se reembolsa también el valor del envío. En el retracto voluntario, el envío inicial y el de la devolución no se reembolsan, salvo que la ley disponga otra cosa.",
          `Contacto para devoluciones: ${N.correo}. Última actualización: ${FECHA_DOCUMENTOS}.`,
        ],
      },
    ],
  },
  {
    slug: "cookies",
    titulo: "Política de cookies y almacenamiento local",
    resumen: ANALITICA_ACTIVA
      ? "Qué guardamos en tu navegador y por qué. No usamos publicidad; las estadísticas de visitas son anónimas y solo si aceptas."
      : "Qué guardamos en tu navegador y por qué. No usamos cookies de publicidad ni de analítica.",
    secciones: [
      {
        titulo: "1. Qué usamos",
        parrafos: [
          ANALITICA_ACTIVA
            ? "MGYJ MARKET no usa cookies de publicidad ni de seguimiento (como Google Analytics o píxeles de redes sociales). Si lo aceptas, contamos las visitas con Plausible, una herramienta que no usa cookies, no guarda tu dirección IP ni datos personales y no te sigue entre sitios: solo sabemos cuántas personas ven cada página."
            : "MGYJ MARKET no usa cookies de publicidad, de seguimiento ni herramientas de analítica (como Google Analytics o píxeles de redes sociales). No medimos tu navegación con terceros.",
          "Para funcionar, guardamos en el almacenamiento local de tu navegador (localStorage) solo lo estrictamente necesario:",
        ],
        lista: [
          "mgyj_token — tu sesión iniciada. Si marcas \"Recordarme\" se guarda hasta que cierres sesión; si no, se borra al cerrar el navegador (sessionStorage). Necesaria.",
          "mgyjmarket_cart — el carrito de compras: los productos que agregaste, para no perderlos al recargar. Necesaria.",
          "mgyjmarket_pending_order — el número del pedido que estás pagando en Wompi, para mostrarte el resultado al volver. Se borra al terminar. Necesaria.",
          "mgyj_cookie_consent — tu elección sobre este aviso. Necesaria.",
          ...(ANALITICA_ACTIVA ? ["plausible_ignore — solo si eliges \"Solo esenciales\": le indica a Plausible que no cuente tus visitas. Necesaria para respetar tu elección."] : []),
        ],
      },
      {
        titulo: "2. Terceros",
        parrafos: [
          "Cuando pagas en línea, la página de pago de Wompi (checkout.wompi.co) puede usar sus propias cookies para procesar el pago y prevenir fraudes. Esas cookies las controla Wompi según su propia política de privacidad.",
          ...(ANALITICA_ACTIVA ? ["Estadísticas: Plausible Insights OÜ (plausible.io, servidores en la Unión Europea) recibe la página visitada, el sitio de origen, el país y el tipo de dispositivo, sin datos que te identifiquen."] : []),
        ],
      },
      {
        titulo: "3. Tu elección",
        parrafos: [
          ANALITICA_ACTIVA
            ? "En el aviso de cookies puedes aceptar (se cuentan tus visitas de forma anónima) o quedarte solo con lo esencial (no se cuentan). La tienda funciona igual en ambos casos."
            : "En el aviso de cookies puedes aceptar o quedarte solo con lo esencial. Como hoy no usamos cookies opcionales, ambas opciones funcionan igual; si en el futuro agregamos alguna (por ejemplo, analítica), solo se activará si la aceptas, y actualizaremos esta política.",
          "Puedes cambiar tu elección cuando quieras desde \"Preferencias de cookies\" en el pie de página, o borrar los datos del sitio desde tu navegador (esto cerrará tu sesión).",
          `Última actualización: ${FECHA_DOCUMENTOS}.`,
        ],
      },
    ],
  },
];

export const documentoPorSlug = (slug: string) => DOCUMENTOS.find((d) => d.slug === slug);

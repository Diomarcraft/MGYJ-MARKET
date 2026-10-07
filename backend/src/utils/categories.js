// La tabla `categories` del script SQL usa códigos como ELEC, ROPA,
// CALZ, HOGA... El frontend (botones de filtro en Dashboard y
// CatalogoPublico) usa slugs fijos en español: electronica, ropa,
// hogar, deportes, juguetes, libros, alimentos, otros.
// Este mapa traduce cate_code -> slug del frontend para que los
// filtros de categoría funcionen igual que en el diseño original.

const CODE_TO_SLUG = {
  ELEC: "electronica",
  ROPA: "ropa",
  CALZ: "ropa",
  HOGA: "hogar",
  DEPO: "deportes",
  BELLE: "otros",
  LIBR: "libros",
  JUGU: "juguetes",
  ACCE: "otros",
  OTRO: "otros",
};

function categoryCodeToSlug(code) {
  return CODE_TO_SLUG[code] || "otros";
}

module.exports = { categoryCodeToSlug };

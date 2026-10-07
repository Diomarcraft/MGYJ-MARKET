// ============================================================
// Motor de búsqueda tolerante (funciones puras, sin base de datos).
//
//  - normalize(): minúsculas, sin tildes, sin signos, espacios simples.
//    Solo se usa para COMPARAR: los nombres guardados no se tocan.
//  - Cada palabra buscada se compara contra las palabras del producto:
//      exacta 1.0 · prefijo ("telefo" → "telefono") 0.9 ·
//      plural/derivada ("telefonos" → "telefono") 0.8 ·
//      dentro de la palabra ("phone" → "iphone") 0.65 ·
//      error de escritura (Damerau-Levenshtein: "samsng", "telofono",
//      "computdor") 0.75 / 0.65 · prefijo con error ("computr") 0.6 ·
//      sinónimo ("celular" ↔ "telefono") × 0.8
//  - Cada campo pesa distinto: nombre 10, marca 7, categoría 5,
//    especificaciones 4, vendedor 3, descripción 2.
//  - Un producto entra si coinciden TODAS las palabras (búsquedas de 1 o
//    2 palabras) o al menos 2 de cada 3 (búsquedas más largas). El orden
//    de las palabras no importa.
//  - Se ordena por: palabras que coinciden, puntaje, y bonos por
//    nombre exacto / frase en el nombre / todas las palabras en el nombre.
// ============================================================

const STOPWORDS = new Set([
  "de", "del", "la", "las", "el", "los", "un", "una", "unos", "unas", "y", "o", "en",
  "con", "para", "por", "a", "al", "lo", "se", "su", "sus", "que",
]);

// Grupos de palabras equivalentes (ya normalizadas).
const SYNONYM_GROUPS = [
  ["celular", "telefono", "smartphone", "movil", "celulares", "telefonos"],
  ["audifonos", "auriculares", "headphones", "cascos", "audifono", "auricular"],
  ["computador", "computadora", "portatil", "laptop", "notebook", "pc", "computadores"],
  ["televisor", "television", "tv", "televisores", "smarttv"],
  ["camara", "camera", "camaras"],
  ["tenis", "zapatillas", "sneakers"],
  ["nevera", "refrigerador", "nevecon"],
  ["reloj", "smartwatch"],
  ["tablet", "tableta"],
  ["parlante", "altavoz", "bafle", "speaker"],
];
const SYNONYMS = new Map();
for (const group of SYNONYM_GROUPS) {
  for (const word of group) SYNONYMS.set(word, group.filter((w) => w !== word));
}

const FIELD_WEIGHTS = { name: 10, brand: 7, category: 5, specs: 4, seller: 3, description: 2 };
// Campos donde se aceptan coincidencias "flojas" (dentro de la palabra,
// errores de escritura). En la descripción solo exactas, prefijos y plurales,
// para no traer productos que apenas mencionan algo parecido.
const LOOSE_FIELDS = new Set(["name", "brand", "category", "specs"]);

function normalize(text) {
  return String(text ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const hasDigit = (w) => /\d/.test(w);

// Palabras normalizadas. "iphone15" también aporta "iphone" y "15".
function tokenize(text) {
  const out = [];
  for (const word of normalize(text).split(" ")) {
    if (!word) continue;
    out.push(word);
    if (/[a-z]\d|\d[a-z]/.test(word)) out.push(...word.split(/(?<=[a-z])(?=\d)|(?<=\d)(?=[a-z])/));
  }
  return out;
}

function uniqueTokens(text, max = 400) {
  return [...new Set(tokenize(text))].slice(0, max);
}

// Palabras de la búsqueda: sin repetidas, sin conectores ("de", "para"…)
// salvo que la búsqueda sea solo eso, y sin letras sueltas.
function queryTokens(query) {
  const all = [...new Set(tokenize(query))].filter((w) => w.length > 1 || hasDigit(w));
  const meaningful = all.filter((w) => !STOPWORDS.has(w));
  return (meaningful.length ? meaningful : all).slice(0, 8);
}

// Distancia de Damerau-Levenshtein (inserción, borrado, cambio y
// letras intercambiadas cuentan 1). Corta en `max` para ir rápido.
function editDistance(a, b, max = 3) {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const rows = a.length + 1;
  const cols = b.length + 1;
  let prev2 = null;
  let prev = Array.from({ length: cols }, (_, j) => j);
  for (let i = 1; i < rows; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j < cols; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (prev2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        v = Math.min(v, prev2[j - 2] + 1);
      }
      cur.push(v);
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
    prev2 = prev;
    prev = cur;
  }
  return prev[cols - 1];
}

// Calidad (0..1) de la coincidencia entre una palabra buscada `t` y una
// palabra del producto `w`. `loose` habilita infijos y errores.
function termQuality(t, w, loose) {
  if (t === w) return 1;
  if (hasDigit(t) || hasDigit(w)) {
    // Números y modelos ("15", "s23"): solo exactos o como inicio, para
    // que "iphone 15" no traiga el "iphone 14".
    return w.startsWith(t) && hasDigit(t) ? 0.85 : 0;
  }
  if (w.startsWith(t)) {
    if (t.length >= 3) return 0.9;
    return loose ? 0.6 : 0; // 2 letras: solo en nombre/marca/categoría/specs
  }
  if (t.startsWith(w) && w.length >= 4 && t.length - w.length <= 3) return 0.8; // plural / derivada
  if (!loose) return 0;
  if (t.length >= 4 && w.includes(t)) return 0.65;
  if (t.length < 4 || w.length < 3) return 0;

  // Errores de escritura sobre la palabra completa.
  const maxFull = t.length <= 6 ? 1 : 2;
  const full = editDistance(t, w, maxFull);
  if (full <= maxFull) return full === 1 ? 0.75 : 0.65;
  // Palabra incompleta y con error ("computr" ~ "computa…").
  if (t.length >= 5 && w.length > t.length) {
    const d = Math.min(editDistance(t, w.slice(0, t.length), 1), editDistance(t, w.slice(0, t.length + 1), 1));
    if (d <= 1) return 0.6;
  }
  return 0;
}

// Formas alternativas de una palabra buscada: ella misma y, si se
// parece a una palabra con sinónimos, esos sinónimos. Un sinónimo vale
// menos que la palabra escrita (× 0.8) y además tanto menos cuanto peor
// se parezca lo escrito a la palabra del grupo: así "telofono" (con error)
// sigue prefiriendo "teléfono" antes que "celular".
function termVariants(t) {
  const variants = [{ term: t, factor: 1 }];
  if (hasDigit(t)) return variants;
  const best = new Map();
  for (const [word, others] of SYNONYMS) {
    const anchor = word === t ? 1 : t.length >= 4 && word.startsWith(t) ? 0.9 : t.length >= 5 && editDistance(t, word, 1) <= 1 ? 0.75 : 0;
    if (!anchor) continue;
    for (const o of others) best.set(o, Math.max(best.get(o) || 0, 0.8 * anchor));
  }
  for (const [term, factor] of best) if (term !== t) variants.push({ term, factor });
  return variants;
}

/**
 * Documento de búsqueda de un producto (se arma una vez y se reutiliza).
 * @param p { name, description, categoryName, categorySlug, categoryCode, specs:[{label,value}], seller }
 */
function buildDoc(p) {
  const specs = Array.isArray(p.specs) ? p.specs : [];
  const brandValues = specs.filter((s) => /^(marca|brand|fabricante)$/.test(normalize(s.label))).map((s) => s.value);
  return {
    nameNorm: normalize(p.name),
    fields: {
      name: uniqueTokens(p.name),
      brand: uniqueTokens(brandValues.join(" ")),
      category: uniqueTokens([p.categoryName, p.categorySlug, p.categoryCode].join(" ")),
      specs: uniqueTokens(specs.map((s) => `${s.label} ${s.value}`).join(" ")),
      seller: uniqueTokens(p.seller),
      description: uniqueTokens(p.description),
    },
  };
}

// Prepara la búsqueda una sola vez (se reutiliza para cada producto).
function prepareQuery(query) {
  const tokens = queryTokens(query);
  return {
    norm: normalize(query),
    tokens,
    variants: tokens.map(termVariants),
    required: tokens.length <= 2 ? tokens.length : Math.ceil(tokens.length * 0.67),
  };
}

/**
 * Puntúa un documento. Devuelve null si no es lo bastante relacionado.
 */
function scoreDoc(doc, prepared) {
  const { tokens, variants, required, norm } = prepared;
  if (!tokens.length) return null;
  let score = 0;
  let matched = 0;
  let inName = 0;
  for (let i = 0; i < tokens.length; i++) {
    let best = 0;
    let bestInName = false;
    for (const [field, words] of Object.entries(doc.fields)) {
      const weight = FIELD_WEIGHTS[field];
      const loose = LOOSE_FIELDS.has(field);
      for (const { term, factor } of variants[i]) {
        for (const w of words) {
          const q = termQuality(term, w, loose) * factor;
          if (q > 0 && q * weight > best) {
            best = q * weight;
            bestInName = field === "name";
          }
        }
      }
    }
    if (best > 0) {
      matched += 1;
      score += best;
      if (bestInName) inName += 1;
    }
  }
  if (matched < required) return null;

  // Bonos de relevancia sobre el nombre.
  if (doc.nameNorm === norm) score += 100;
  else if (doc.nameNorm.startsWith(norm)) score += 40;
  else if (` ${doc.nameNorm} `.includes(` ${norm} `)) score += 25;
  if (inName === tokens.length) score += 20;
  // Entre nombres que coinciden igual, gana el más corto ("iPhone 15"
  // antes que "iPhone 15 Pro Max").
  score -= Math.max(0, doc.fields.name.length - tokens.length) * 0.5;
  return { matched, score };
}

module.exports = { normalize, tokenize, queryTokens, editDistance, termQuality, buildDoc, prepareQuery, scoreDoc, SYNONYM_GROUPS };

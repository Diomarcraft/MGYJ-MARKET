// Optimiza las imágenes que YA están en uploads/ (las nuevas se
// optimizan solas al subirse). Reduce tamaño, recomprime y quita EXIF.
// No cambia nombres ni rutas: la base de datos no se toca.
//
//   npm run images:optimize
require("dotenv").config({ path: require("path").join(__dirname, "../.env") });
const fs = require("fs");
const path = require("path");
const { UPLOAD_ROOT, optimizeFile, MAX_SIDE } = require("../src/utils/imageStore");

(async () => {
  let before = 0, after = 0, changed = 0, total = 0;
  for (const kind of Object.keys(MAX_SIDE)) {
    const dir = path.join(UPLOAD_ROOT, kind);
    if (!fs.existsSync(dir)) continue;
    for (const name of fs.readdirSync(dir)) {
      const file = path.join(dir, name);
      if (!fs.statSync(file).isFile()) continue;
      total += 1;
      const b = fs.statSync(file).size;
      try {
        if (await optimizeFile(file, MAX_SIDE[kind])) changed += 1;
      } catch (err) {
        console.warn("Se omitió", kind + "/" + name, "-", err.message);
      }
      before += b;
      after += fs.statSync(file).size;
    }
  }
  const mb = (n) => (n / 1024 / 1024).toFixed(2) + " MB";
  console.log(`Imágenes revisadas: ${total}, optimizadas: ${changed}. Antes ${mb(before)}, ahora ${mb(after)}.`);
})();

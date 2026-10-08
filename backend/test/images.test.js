const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");

process.env.UPLOADS_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "mgyj-img-"));
const sharp = require("sharp");
const { optimizeFile, writeDataUrl, UPLOAD_ROOT } = require("../src/utils/imageStore");

test("optimización: reduce fotos grandes, conserva formato y nombre", async () => {
  const big = await sharp({ create: { width: 3200, height: 2400, channels: 3, background: { r: 200, g: 120, b: 40 } } })
    .jpeg({ quality: 100 }).withExif({ IFD0: { Copyright: "x" } }).toBuffer();
  const file = path.join(UPLOAD_ROOT, "foto.jpg");
  fs.writeFileSync(file, big);
  assert.strictEqual(await optimizeFile(file, 1600), true);
  const meta = await sharp(fs.readFileSync(file)).metadata();
  assert.strictEqual(meta.format, "jpeg");
  assert.strictEqual(meta.width, 1600);
  assert.strictEqual(meta.height, 1200);
  assert.ok(!meta.exif, "sin EXIF");
  assert.ok(fs.statSync(file).size < big.length);
});

test("optimización: GIF no se toca; imagen subida queda optimizada en segundo plano", async () => {
  const gif = path.join(UPLOAD_ROOT, "a.gif");
  fs.writeFileSync(gif, Buffer.from("GIF89a"));
  assert.strictEqual(await optimizeFile(gif), false);

  const png = await sharp({ create: { width: 2000, height: 1000, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0.5 } } }).png().toBuffer();
  const stored = writeDataUrl(`data:image/png;base64,${png.toString("base64")}`, "avatars");
  const file = path.join(UPLOAD_ROOT, stored.slice("/uploads/".length));
  let w = 0;
  for (let i = 0; i < 50 && w !== 512; i++) {
    await new Promise((r) => setTimeout(r, 100));
    w = (await sharp(fs.readFileSync(file)).metadata()).width;
  }
  assert.strictEqual(w, 512, "avatar reducido a 512 px");
});

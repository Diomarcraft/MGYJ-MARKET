// Antes de las pruebas: el frontend debe estar compilado (la base de
// pruebas la prepara servidor.js al arrancar).
const fs = require("fs");
const path = require("path");

module.exports = async () => {
  if (!fs.existsSync(path.join(__dirname, "../figma_frontend/dist/index.html"))) {
    throw new Error("Falta compilar el frontend: cd figma_frontend && npm run build");
  }
};

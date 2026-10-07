const pool = require("../config/database");

// Catálogos que necesita el formulario de registro.
// Se devuelve la descripción en español como nombre visible.
async function listDocumentTypes() {
  const [rows] = await pool.query(
    `SELECT doty_id AS id, doty_code AS code, COALESCE(doty_description, doty_name) AS name
     FROM document_types WHERE doty_is_active = 1 ORDER BY doty_id`
  );
  return rows;
}

async function listSexes() {
  const [rows] = await pool.query(
    `SELECT sexe_id AS id, sexe_code AS code, COALESCE(sexe_description, sexe_name) AS name
     FROM sexes WHERE sexe_is_active = 1 ORDER BY sexe_id`
  );
  return rows;
}

async function listGenders() {
  const [rows] = await pool.query(
    `SELECT gend_id AS id, gend_code AS code, COALESCE(gend_description, gend_name) AS name
     FROM genders WHERE gend_is_active = 1 ORDER BY gend_id`
  );
  return rows;
}

module.exports = { listDocumentTypes, listSexes, listGenders };

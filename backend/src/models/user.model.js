const pool = require("../config/database");
const { appRoleToCode, roleCodeToApp } = require("../utils/roles");

// Trae, para un usuario, su rol "principal" (el primero que tenga
// asignado). El formulario de registro solo asigna un rol, así que
// en la práctica siempre hay exactamente uno.
const BASE_SELECT = `
  SELECT
    u.user_id            AS id,
    u.user_first_name    AS first_name,
    u.user_last_name     AS last_name,
    u.user_document_number AS document_number,
    u.user_email          AS email,
    u.user_phone_number   AS phone,
    u.user_department     AS department,
    u.user_city           AS city,
    u.user_city_dane_code AS city_code,
    u.user_address        AS address,
    u.user_sexe_id        AS sex_id,
    u.user_gend_id        AS gender_id,
    u.user_gender_other   AS gender_other,
    u.user_avatar_url    AS avatar_url,
    u.user_is_company    AS is_company,
    u.user_company_name  AS company_name,
    u.user_company_rut   AS company_rut,
    u.user_is_active     AS is_active,
    u.user_whatsapp_opt_in AS whatsapp_opt_in,
    u.user_created_at    AS created_at,
    (
      SELECT r.role_code FROM users_roles ur
      JOIN roles r ON r.role_id = ur.role_id
      WHERE ur.user_id = u.user_id
      -- Un usuario puede tener más de un rol (p. ej. admin que también
      -- compra); si los tiene, el de más jerarquía manda, sin importar
      -- cuál se haya asignado primero.
      ORDER BY FIELD(r.role_code, 'ADMIN', 'SELLER', 'BUYER') ASC
      LIMIT 1
    ) AS role_code,
    (
      SELECT dt.doty_id FROM users_document_types udt
      JOIN document_types dt ON dt.doty_id = udt.doty_id
      WHERE udt.user_id = u.user_id LIMIT 1
    ) AS document_type_id,
    (
      SELECT COALESCE(dt.doty_description, dt.doty_name) FROM users_document_types udt
      JOIN document_types dt ON dt.doty_id = udt.doty_id
      WHERE udt.user_id = u.user_id LIMIT 1
    ) AS document_type_name,
    (SELECT COALESCE(s.sexe_description, s.sexe_name) FROM sexes s WHERE s.sexe_id = u.user_sexe_id) AS sex_name,
    (SELECT COALESCE(g.gend_description, g.gend_name) FROM genders g WHERE g.gend_id = u.user_gend_id) AS gender_name,
    (SELECT a.acce_username FROM accesses a WHERE a.acce_user_id = u.user_id LIMIT 1) AS username,
    -- Versión de sesión: cambia al cambiar/restablecer la contraseña e
    -- invalida los JWT emitidos antes (migración 10).
    (SELECT a.acce_token_version FROM accesses a WHERE a.acce_user_id = u.user_id LIMIT 1) AS token_version
  FROM users u
`;

function rowToUser(row) {
  if (!row) return null;
  const isCompany = !!row.is_company;
  const companyName = row.company_name || "";
  const fullName = `${row.first_name ?? ""} ${row.last_name ?? ""}`.trim();
  return {
    id: String(row.id),
    nombre: isCompany && companyName ? companyName : fullName,
    firstName: row.first_name ?? "",
    lastName: row.last_name ?? "",
    email: row.email,
    telefono: row.phone || "",
    department: row.department || "",
    departmentCode: row.city_code ? String(row.city_code).slice(0, 2) : "",
    city: row.city || "",
    cityCode: row.city_code || "",
    address: row.address || "",
    username: row.username || "",
    whatsappAvisos: !!Number(row.whatsapp_opt_in || 0),
    rol: roleCodeToApp(row.role_code),
    profileImage: row.avatar_url || null,
    isCompany,
    companyName,
    companyRut: row.company_rut || "",
    documentTypeId: row.document_type_id ? String(row.document_type_id) : "",
    documentType: row.document_type_name || "",
    documentNumber: row.document_number || "",
    sexId: row.sex_id ? String(row.sex_id) : "",
    sex: row.sex_name || "",
    genderId: row.gender_id ? String(row.gender_id) : "",
    gender: row.gender_other || row.gender_name || "",
    genderOther: row.gender_other || "",
  };
}

// Lo único que otro usuario puede saber de alguien.
function rowToPublicUser(row) {
  const user = rowToUser(row);
  if (!user) return null;
  return {
    id: user.id,
    nombre: user.nombre,
    rol: user.rol,
    profileImage: user.profileImage,
    isCompany: user.isCompany,
    companyName: user.companyName,
  };
}

async function findById(id) {
  const [rows] = await pool.query(`${BASE_SELECT} WHERE u.user_id = ?`, [id]);
  return rows[0] || null;
}

async function findByEmail(email) {
  const [rows] = await pool.query(`${BASE_SELECT} WHERE u.user_email = ?`, [email]);
  return rows[0] || null;
}

async function listActive() {
  const [rows] = await pool.query(`${BASE_SELECT} WHERE u.user_is_active = 1 ORDER BY u.user_created_at DESC`);
  return rows;
}

async function listAllForAdmin() {
  const [rows] = await pool.query(`${BASE_SELECT} ORDER BY u.user_created_at DESC`);
  return rows;
}

async function documentExists(documentNumber) {
  const [rows] = await pool.query(`SELECT 1 FROM users WHERE user_document_number = ? LIMIT 1`, [documentNumber]);
  return rows.length > 0;
}

// Crea el usuario + su acceso (login) + su rol + su tipo de documento
// dentro de una sola transacción.
async function createUserTx({
  firstName, lastName, email, phone, passwordHash, appRole, avatarUrl,
  isCompany, companyName, companyRut,
  username, documentTypeId, documentNumber, sexId, genderId, genderOther,
  department = null, city = null, cityCode = null, address = null,
  consents = [],
}) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [userResult] = await conn.query(
      `INSERT INTO users
        (user_first_name, user_last_name, user_document_number, user_email, user_phone_number,
         user_department, user_city, user_city_dane_code, user_address,
         user_sexe_id, user_gend_id, user_gender_other,
         user_avatar_url, user_is_company, user_company_name, user_company_rut, user_is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
      [
        firstName, lastName, documentNumber || null, email, phone || null,
        department, city, cityCode, address,
        sexId || null, genderId || null, genderOther || null,
        avatarUrl || null, isCompany ? 1 : 0, companyName || null, companyRut || null,
      ]
    );
    const userId = userResult.insertId;

    if (documentTypeId) {
      await conn.query(`INSERT INTO users_document_types (user_id, doty_id) VALUES (?, ?)`, [userId, documentTypeId]);
    }

    await conn.query(
      `INSERT INTO accesses (acce_user_id, acce_username, acce_password_hash) VALUES (?, ?, ?)`,
      [userId, username || email, passwordHash]
    );

    const roleCode = appRoleToCode(appRole);
    const [roleRows] = await conn.query(`SELECT role_id FROM roles WHERE role_code = ? LIMIT 1`, [roleCode]);
    if (roleRows.length === 0) {
      throw new Error(`No existe el rol ${roleCode} en la tabla roles`);
    }
    await conn.query(`INSERT INTO users_roles (user_id, role_id) VALUES (?, ?)`, [userId, roleRows[0].role_id]);

    // Autorizaciones aceptadas en el registro (términos, privacidad).
    const consentModel = require("./consent.model");
    for (const c of consents) await consentModel.record({ ...c, userId }, conn);

    await conn.commit();
    return userId;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

async function updateProfile(id, {
  firstName, lastName, phone, avatarUrl, companyName, companyRut,
  sexId, genderId, genderOther, documentTypeId, documentNumber,
  department, city, cityCode, address,
}) {
  const sets = [];
  const params = [];
  if (firstName !== undefined) { sets.push("user_first_name = ?"); params.push(firstName); }
  if (lastName !== undefined) { sets.push("user_last_name = ?"); params.push(lastName); }
  if (phone !== undefined) { sets.push("user_phone_number = ?"); params.push(phone); }
  if (cityCode !== undefined) {
    sets.push("user_department = ?", "user_city = ?", "user_city_dane_code = ?");
    params.push(department, city, cityCode);
  }
  if (address !== undefined) { sets.push("user_address = ?"); params.push(address); }
  if (avatarUrl !== undefined) { sets.push("user_avatar_url = ?"); params.push(avatarUrl); }
  if (companyName !== undefined) { sets.push("user_company_name = ?"); params.push(companyName); }
  if (companyRut !== undefined) { sets.push("user_company_rut = ?"); params.push(companyRut); }
  if (sexId !== undefined) { sets.push("user_sexe_id = ?"); params.push(sexId || null); }
  if (genderId !== undefined) { sets.push("user_gend_id = ?"); params.push(genderId || null); }
  if (genderOther !== undefined) { sets.push("user_gender_other = ?"); params.push(genderOther || null); }
  // Por seguridad, el número de documento solo llega hasta acá cuando
  // el controlador (auth.controller.js) ya comprobó que el usuario
  // todavía no tenía uno guardado — nunca sobrescribe uno existente.
  if (documentNumber !== undefined) { sets.push("user_document_number = ?"); params.push(documentNumber); }

  if (sets.length > 0) {
    params.push(id);
    await pool.query(`UPDATE users SET ${sets.join(", ")} WHERE user_id = ?`, params);
  }

  if (documentTypeId !== undefined) {
    await pool.query(
      `INSERT INTO users_document_types (user_id, doty_id) VALUES (?, ?)
       ON DUPLICATE KEY UPDATE doty_id = VALUES(doty_id)`,
      [id, documentTypeId]
    );
  }
}

async function setActive(id, isActive) {
  await pool.query(`UPDATE users SET user_is_active = ? WHERE user_id = ?`, [isActive ? 1 : 0, id]);
}

async function setRole(id, appRole) {
  const roleCode = appRoleToCode(appRole);
  const [roleRows] = await pool.query(`SELECT role_id FROM roles WHERE role_code = ? LIMIT 1`, [roleCode]);
  if (roleRows.length === 0) throw new Error(`No existe el rol ${roleCode}`);
  const roleId = roleRows[0].role_id;

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query(`DELETE FROM users_roles WHERE user_id = ?`, [id]);
    await conn.query(`INSERT INTO users_roles (user_id, role_id) VALUES (?, ?)`, [id, roleId]);
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

async function countAll() {
  const [rows] = await pool.query(`SELECT COUNT(*) AS c FROM users`);
  return rows[0].c;
}

module.exports = {
  rowToUser,
  rowToPublicUser,
  findById,
  findByEmail,
  listActive,
  listAllForAdmin,
  createUserTx,
  documentExists,
  updateProfile,
  setActive,
  setRole,
  countAll,
};

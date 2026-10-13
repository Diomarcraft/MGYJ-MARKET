const pool = require("../config/database");

async function listForUser(userId, limit = 50) {
  const [rows] = await pool.query(
    `SELECT noti_id AS id, noti_title AS title, noti_content AS content, noti_is_read AS is_read, noti_created_at AS created_at
     FROM notifications WHERE noti_user_id = ? ORDER BY noti_created_at DESC LIMIT ?`,
    [userId, limit]
  );
  return rows.map((r) => ({ id: r.id, title: r.title, content: r.content, is_read: !!r.is_read, created_at: r.created_at }));
}

// Solo las notificaciones nuevas desde el último id visto (para el
// sondeo de toasts, que reemplaza la suscripción realtime de Supabase).
async function listNewerThan(userId, sinceId) {
  const [rows] = await pool.query(
    `SELECT noti_id AS id, noti_title AS title, noti_content AS content, noti_is_read AS is_read, noti_created_at AS created_at
     FROM notifications WHERE noti_user_id = ? AND noti_id > ? ORDER BY noti_id ASC`,
    [userId, sinceId || 0]
  );
  return rows.map((r) => ({ id: r.id, title: r.title, content: r.content, is_read: !!r.is_read, created_at: r.created_at }));
}

async function countUnread(userId) {
  const [rows] = await pool.query(
    `SELECT COUNT(*) AS c FROM notifications WHERE noti_user_id = ? AND noti_is_read = 0`,
    [userId]
  );
  return rows[0].c;
}

async function create({ userId, title, content }) {
  const [r] = await pool.query(`INSERT INTO notifications (noti_user_id, noti_title, noti_content) VALUES (?, ?, ?)`, [userId, title, content]);
  // Aviso instantáneo si la persona tiene la app abierta (ver realtime.service).
  require("../services/realtime.service").publish(userId, "notification", { id: r.insertId, title });
  // Avisos importantes también por WhatsApp, si la persona lo activó (nunca lanza error).
  require("../services/whatsapp.service").avisar(userId, title, content);
}

async function remove(id, userId) {
  await pool.query(`DELETE FROM notifications WHERE noti_id = ? AND noti_user_id = ?`, [id, userId]);
}

async function markRead(id, userId) {
  await pool.query(`UPDATE notifications SET noti_is_read = 1 WHERE noti_id = ? AND noti_user_id = ?`, [id, userId]);
}

async function markAllRead(userId) {
  await pool.query(`UPDATE notifications SET noti_is_read = 1 WHERE noti_user_id = ?`, [userId]);
}

module.exports = { listForUser, listNewerThan, countUnread, create, remove, markRead, markAllRead };

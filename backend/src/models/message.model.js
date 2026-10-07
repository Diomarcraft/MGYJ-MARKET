const pool = require("../config/database");

const { isStoredAny } = require("../utils/imageStore");

const PAGE = 100;

// Foto del chat: archivo (/uploads/chat/…) o, en mensajes antiguos, base64.
function isImageContent(content) {
  return typeof content === "string" && (content.startsWith("data:image/") || isStoredAny(content, "chat"));
}

// Los mensajes más recientes de la conversación (en orden cronológico).
// `before` = id de mensaje: trae los anteriores a ese (para "ver más").
async function listByConversation(convId, { before, limit } = {}) {
  const lim = Math.min(Math.max(parseInt(limit, 10) || PAGE, 1), PAGE);
  const beforeId = parseInt(before, 10) || null;
  const [rows] = await pool.query(
    `SELECT mess_id AS id, mess_sender_id AS sender_id, mess_content AS content, mess_created_at AS created_at
     FROM messages WHERE mess_conv_id = ? ${beforeId ? "AND mess_id < ?" : ""}
     ORDER BY mess_id DESC LIMIT ?`,
    beforeId ? [convId, beforeId, lim + 1] : [convId, lim + 1]
  );
  const hasMore = rows.length > lim;
  const messages = rows.slice(0, lim).reverse().map((r) => ({
    id: r.id,
    sender_id: String(r.sender_id),
    content: r.content,
    is_image: isImageContent(r.content) || r.content.startsWith("__FILE__"),
    created_at: r.created_at,
  }));
  return { messages, hasMore };
}

async function markRead(convId, userId) {
  await pool.query(
    `UPDATE messages SET mess_is_read = 1, mess_read_at = NOW() WHERE mess_conv_id = ? AND mess_sender_id <> ?`,
    [convId, userId]
  );
}

async function create({ convId, senderId, content }) {
  const [result] = await pool.query(
    `INSERT INTO messages (mess_conv_id, mess_sender_id, mess_content, mess_is_read) VALUES (?, ?, ?, 0)`,
    [convId, senderId, content]
  );
  const [rows] = await pool.query(`SELECT mess_created_at AS created_at FROM messages WHERE mess_id = ?`, [result.insertId]);
  return { id: result.insertId, created_at: rows[0].created_at };
}

async function countBySender(userId) {
  const [rows] = await pool.query(`SELECT COUNT(*) AS c FROM messages WHERE mess_sender_id = ?`, [userId]);
  return rows[0].c;
}

async function countTotal() {
  const [rows] = await pool.query(`SELECT COUNT(*) AS c FROM messages`);
  return rows[0].c;
}

module.exports = { isImageContent, listByConversation, markRead, create, countBySender, countTotal };

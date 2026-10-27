const pool = require("../config/database");

async function listForUser(userId) {
  const [convs] = await pool.query(
    `SELECT conv_id AS id, conv_buyer_id AS buyer_id, conv_seller_id AS seller_id, conv_updated_at AS updated_at
     FROM conversations
     WHERE (conv_buyer_id = ? OR conv_seller_id = ?) AND conv_is_active = 1
     ORDER BY conv_updated_at DESC, conv_created_at DESC`,
    [userId, userId]
  );
  if (convs.length === 0) return [];

  const ids = convs.map((c) => c.id);
  const otherIds = convs.map((c) => (String(c.buyer_id) === String(userId) ? c.seller_id : c.buyer_id));
  const [otherUsers] = await pool.query(
    `SELECT u.user_id AS id, u.user_first_name AS first_name, u.user_last_name AS last_name,
            u.user_avatar_url AS avatar_url, u.user_is_company AS is_company, u.user_company_name AS company_name
     FROM users u WHERE u.user_id IN (?)`,
    [otherIds.length ? otherIds : [0]]
  );
  const userMap = {};
  otherUsers.forEach((u) => { userMap[u.id] = u; });

  // Solo el ÚLTIMO mensaje de cada conversación y el conteo de no
  // leídos (antes se traían todos los mensajes de todas las conversaciones).
  const [lastRows] = await pool.query(
    `SELECT m.mess_conv_id AS conv_id, LEFT(m.mess_content, 60) AS content, m.mess_created_at AS created_at
     FROM messages m
     JOIN (SELECT mess_conv_id, MAX(mess_id) AS max_id FROM messages WHERE mess_conv_id IN (?) GROUP BY mess_conv_id) x
       ON x.max_id = m.mess_id`,
    [ids]
  );
  const lastByConv = {};
  lastRows.forEach((m) => { lastByConv[m.conv_id] = m; });

  const [unreadRows] = await pool.query(
    `SELECT mess_conv_id AS conv_id, COUNT(*) AS c FROM messages
     WHERE mess_conv_id IN (?) AND mess_is_read = 0 AND mess_sender_id <> ? GROUP BY mess_conv_id`,
    [ids, userId]
  );
  const unreadByConv = {};
  unreadRows.forEach((r) => { unreadByConv[r.conv_id] = Number(r.c); });

  const preview = (content) => {
    const text = String(content);
    if (text.startsWith("data:image/") || text.startsWith("/uploads/chat/")) return "[Imagen]";
    if (text.startsWith("__FILE__")) return "[Archivo]";
    return text.slice(0, 40);
  };

  // Una conversación sin mensajes solo la ve quien la abrió (el comprador):
  // al vendedor le aparece cuando le llega el primer mensaje.
  return convs.filter((c) => lastByConv[c.id] || String(c.buyer_id) === String(userId)).map((c) => {
    const otherId = String(c.buyer_id) === String(userId) ? c.seller_id : c.buyer_id;
    const other = userMap[otherId];
    const last = lastByConv[c.id];
    // El correo del otro participante no se envía: es un dato privado.
    return {
      id: c.id,
      other_user_id: String(otherId),
      other_name: other
        ? (other.is_company && other.company_name ? other.company_name : `${other.first_name} ${other.last_name}`.trim())
        : "Usuario",
      other_avatar: other ? other.avatar_url || "" : "",
      last_message: last ? preview(last.content) : undefined,
      last_time: last ? last.created_at : undefined,
      unread: unreadByConv[c.id] || 0,
    };
  });
}

async function findByParticipants(buyerId, sellerId) {
  const [rows] = await pool.query(
    `SELECT conv_id AS id FROM conversations WHERE conv_buyer_id = ? AND conv_seller_id = ? LIMIT 1`,
    [buyerId, sellerId]
  );
  return rows[0] ? rows[0].id : null;
}

async function create(buyerId, sellerId) {
  const [result] = await pool.query(
    `INSERT INTO conversations (conv_buyer_id, conv_seller_id) VALUES (?, ?)`,
    [buyerId, sellerId]
  );
  return result.insertId;
}

async function isParticipant(convId, userId) {
  const [rows] = await pool.query(
    `SELECT conv_id FROM conversations WHERE conv_id = ? AND (conv_buyer_id = ? OR conv_seller_id = ?) LIMIT 1`,
    [convId, userId, userId]
  );
  return rows.length > 0;
}

async function otherParticipant(convId, userId) {
  const [rows] = await pool.query(
    `SELECT conv_buyer_id AS buyer_id, conv_seller_id AS seller_id FROM conversations WHERE conv_id = ? LIMIT 1`,
    [convId]
  );
  if (rows.length === 0) return null;
  const { buyer_id, seller_id } = rows[0];
  return String(buyer_id) === String(userId) ? seller_id : buyer_id;
}

async function touch(convId) {
  await pool.query(`UPDATE conversations SET conv_updated_at = NOW() WHERE conv_id = ?`, [convId]);
}

async function countUnreadMessages(userId) {
  const [rows] = await pool.query(
    `SELECT COUNT(*) AS c FROM messages m
     JOIN conversations c ON c.conv_id = m.mess_conv_id
     WHERE (c.conv_buyer_id = ? OR c.conv_seller_id = ?) AND m.mess_sender_id <> ? AND m.mess_is_read = 0`,
    [userId, userId, userId]
  );
  return rows[0].c;
}

async function countForUser(userId) {
  const [rows] = await pool.query(
    `SELECT COUNT(*) AS c FROM conversations WHERE conv_buyer_id = ? OR conv_seller_id = ?`,
    [userId, userId]
  );
  return rows[0].c;
}

module.exports = { listForUser, findByParticipants, create, isParticipant, otherParticipant, touch, countForUser, countUnreadMessages };

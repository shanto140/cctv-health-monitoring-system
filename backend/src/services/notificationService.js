import pool from "../config/db.js";
import { emitToUser } from "../sockets/notificationSocket.js";

export const createNotification = async ({ receiverId, receiverRole, message, meta = null }) => {
  const cleanMessage = String(message || "").slice(0, 255);

  const [result] = await pool.query(
    `INSERT INTO notifications (receiver_id, receiver_role, message)
     VALUES (?, ?, ?)`,
    [receiverId, receiverRole, cleanMessage]
  );

  const notification = {
    id: result.insertId,
    receiver_id: receiverId,
    receiver_role: receiverRole,
    message: cleanMessage,
    is_read: 0,
    created_at: new Date().toISOString(),
    ...(meta || {}),
  };

  emitToUser(receiverRole, receiverId, "notification:new", notification);
  return notification;
};

export const notifyAdmins = async ({ message, meta = null }) => {
  const [admins] = await pool.query(
    `SELECT id FROM admins`
  );

  await Promise.all(
    admins.map((admin) =>
      createNotification({
        receiverId: admin.id,
        receiverRole: "Admin",
        message,
        meta,
      })
    )
  );
};

export const getNotificationsForUser = async ({ userId, role, unreadOnly = false, limit = 20 }) => {
  const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 50);
  const conditions = ["receiver_id = ?", "receiver_role = ?"];
  const params = [userId, role];

  if (unreadOnly) {
    conditions.push("is_read = FALSE");
  }

  const whereClause = `WHERE ${conditions.join(" AND ")}`;

  const [rows] = await pool.query(
    `SELECT id, receiver_id, receiver_role, message, is_read, created_at
     FROM notifications
     ${whereClause}
     ORDER BY created_at DESC, id DESC
     LIMIT ?`,
    [...params, safeLimit]
  );

  const [[{ unreadCount }]] = await pool.query(
    `SELECT COUNT(*) AS unreadCount
     FROM notifications
     WHERE receiver_id = ? AND receiver_role = ? AND is_read = FALSE`,
    [userId, role]
  );

  return { data: rows, unreadCount };
};

export const markNotificationsAsRead = async ({ userId, role, ids = null }) => {
  if (Array.isArray(ids) && ids.length > 0) {
    const cleanIds = ids.map(Number).filter((n) => Number.isInteger(n) && n > 0);
    if (cleanIds.length === 0) return { updated: 0 };

    const [result] = await pool.query(
      `UPDATE notifications
       SET is_read = TRUE
       WHERE receiver_id = ? AND receiver_role = ? AND id IN (?)`,
      [userId, role, cleanIds]
    );
    return { updated: result.affectedRows };
  }

  const [result] = await pool.query(
    `UPDATE notifications
     SET is_read = TRUE
     WHERE receiver_id = ? AND receiver_role = ? AND is_read = FALSE`,
    [userId, role]
  );
  return { updated: result.affectedRows };
};

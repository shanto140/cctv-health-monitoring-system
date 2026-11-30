import {
  getNotificationsForUser,
  markNotificationsAsRead,
} from "../services/notificationService.js";

export const getMyNotifications = async (req, res) => {
  try {
    const unreadOnly = req.query.unread === "true";
    const limit = parseInt(req.query.limit, 10) || 20;

    const result = await getNotificationsForUser({
      userId: req.user.id,
      role: req.user.role,
      unreadOnly,
      limit,
    });

    res.status(200).json(result);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Failed to fetch notifications" });
  }
};

export const markRead = async (req, res) => {
  try {
    const { ids } = req.body || {};
    const result = await markNotificationsAsRead({
      userId: req.user.id,
      role: req.user.role,
      ids,
    });

    res.status(200).json({ message: "Notifications marked as read", ...result });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Failed to update notifications" });
  }
};

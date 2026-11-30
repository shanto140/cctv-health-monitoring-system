import api from "./axiosInstance";

export const getNotifications = async ({ unread = false, limit = 20 } = {}) => {
  const res = await api.get("/notifications", {
    params: { unread: unread ? "true" : undefined, limit },
  });
  return res.data;
};

export const markNotificationsRead = async (ids = null) => {
  const payload = Array.isArray(ids) && ids.length > 0 ? { ids } : {};
  const res = await api.patch("/notifications/mark-read", payload);
  return res.data;
};

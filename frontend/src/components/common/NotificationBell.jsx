import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Bell, CheckCheck, X } from "lucide-react";
import { io } from "socket.io-client";
import { useAuth } from "../../context/AuthContext";
import { getNotifications, markNotificationsRead } from "../../api/notificationApi";

export default function NotificationBell() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState(null);
  const menuRef = useRef(null);
  const toastTimerRef = useRef(null);

  const loadNotifications = async () => {
    if (!user) return;
    setLoading(true);
    try {
      const res = await getNotifications({ limit: 20 });
      setNotifications(res.data || []);
      setUnreadCount(res.unreadCount || 0);
    } catch (err) {
      console.error("Failed to fetch notifications:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!user?.id || !user?.role) return;

    loadNotifications();

    const socket = io(import.meta.env.VITE_BACKEND_URL, {
      withCredentials: true,
    });

    socket.on("connect", () => {
      socket.emit("join", { role: user.role, id: user.id });
    });

    socket.on("notification:new", (incoming) => {
      setNotifications((prev) => {
        if (prev.some((n) => n.id === incoming.id)) return prev;
        return [incoming, ...prev].slice(0, 20);
      });
      setUnreadCount((c) => c + 1);
      setToast(incoming);

      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      toastTimerRef.current = setTimeout(() => setToast(null), 4500);
    });

    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      socket.disconnect();
    };
  }, [user?.id, user?.role]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const handleEsc = (e) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleEsc);
    };
  }, []);

  const handleMarkAllRead = async () => {
    if (unreadCount === 0) return;
    try {
      await markNotificationsRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: 1 })));
      setUnreadCount(0);
    } catch (err) {
      console.error("Failed to mark notifications as read:", err);
    }
  };

  const handleToggle = async () => {
    const nextOpen = !open;
    setOpen(nextOpen);
    if (nextOpen && unreadCount > 0) {
      await handleMarkAllRead();
    }
  };

  const handleNotificationClick = (item) => {
    setOpen(false);

 
    const incidentIdFromMeta = item.reference_type === "incident" ? item.reference_id : null;
    const incidentIdFromMsg = (() => {
      const match = item.message && item.message.match(/#(\d+)/);
      return match ? Number(match[1]) : null;
    })();
    const incidentId = incidentIdFromMeta || incidentIdFromMsg;

    if (user?.role === "Admin") {
      navigate(incidentId ? `/admin/incidents/${incidentId}` : "/admin/incidents");
    } else if (user?.role === "Technician") {
      navigate(incidentId ? `/technician/incidents/${incidentId}` : "/technician/incidents");
    }
  };

  return (
    <>
      <div className="relative" ref={menuRef}>
        <button
          onClick={handleToggle}
          className="relative p-2 rounded-lg hover:bg-slate-100 transition-colors"
          aria-label="Notifications"
          aria-expanded={open}
        >
          <Bell size={20} className="text-slate-600" />
          {unreadCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] font-semibold flex items-center justify-center">
              {unreadCount > 99 ? "99+" : unreadCount}
            </span>
          )}
        </button>

        {open && (
          <div className="absolute right-0 mt-2 w-80 bg-white rounded-xl border border-slate-200 shadow-lg z-20 overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
              <h3 className="text-xs font-semibold text-slate-800 uppercase tracking-wide">
                Notifications
              </h3>
              {notifications.some((n) => !n.is_read) && (
                <button
                  onClick={handleMarkAllRead}
                  className="flex items-center gap-1 text-xs text-slate-500 hover:text-slate-800"
                >
                  <CheckCheck size={13} />
                  Mark read
                </button>
              )}
            </div>

            <div className="max-h-80 overflow-y-auto divide-y divide-slate-50">
              {loading && notifications.length === 0 ? (
                <p className="p-4 text-center text-xs text-slate-400">Loading...</p>
              ) : notifications.length === 0 ? (
                <p className="p-6 text-center text-xs text-slate-400">No notifications yet</p>
              ) : (
                notifications.map((item) => (
                  <button
                    key={item.id}
                    onClick={() => handleNotificationClick(item)}
                    className={`w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors flex items-start gap-2.5 ${
                      !item.is_read ? "bg-amber-50/40" : ""
                    }`}
                  >
                    <span
                      className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${
                        !item.is_read ? "bg-amber-500" : "bg-transparent"
                      }`}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs text-slate-700 leading-relaxed">{item.message}</p>
                      <p className="text-[11px] text-slate-400 mt-1 font-mono">
                        {new Date(item.created_at).toLocaleString()}
                      </p>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        )}
      </div>

      {toast && (
        <div className="fixed bottom-5 right-5 z-50 max-w-sm bg-slate-900 text-white rounded-xl shadow-lg border border-slate-700 px-4 py-3 flex items-start gap-3">
          <Bell size={16} className="text-amber-400 mt-0.5 shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium text-amber-400">New Notification</p>
            <p className="text-xs text-slate-200 mt-0.5">{toast.message}</p>
          </div>
          <button
            onClick={() => setToast(null)}
            className="text-slate-400 hover:text-white"
            aria-label="Close notification"
          >
            <X size={14} />
          </button>
        </div>
      )}
    </>
  );
}

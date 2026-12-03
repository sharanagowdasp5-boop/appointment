import { useEffect, useState } from "react";
import { api } from "../lib/api";

export default function NotificationBell({ user }) {
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!user) return;
    api("/notifications")
      .then(({ notifications: items }) => { setNotifications(items || []); setError(""); })
      .catch((requestError) => setError(requestError.message));
  }, [user]);

  const markRead = async (item) => {
    if (item.readAt) return;
    try {
      const { notification } = await api(`/notifications/${item._id}/read`, { method: "PATCH" });
      setNotifications((current) => current.map((entry) => entry._id === item._id ? notification : entry));
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  const unread = notifications.filter((item) => !item.readAt).length;
  return (
    <div className="notification-wrap">
      <button className="notification-button" onClick={() => setOpen(!open)} aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`} aria-expanded={open}>
        <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" /><path d="M10 21h4" /></svg>
        {unread > 0 && <span>{unread > 9 ? "9+" : unread}</span>}
      </button>
      {open && <section className="notification-popover" aria-label="Notifications"><div className="notification-heading"><strong>Notifications</strong><button onClick={() => setOpen(false)} aria-label="Close notifications">×</button></div>{error && <p className="chat-error" role="alert">{error}</p>}{notifications.length ? notifications.map((item) => <button key={item._id} className={`notification-item${item.readAt ? "" : " unread"}`} onClick={() => markRead(item)}><span className="notification-dot" /><span><strong>{item.title}</strong><small>{item.message}</small><small>{new Date(item.createdAt).toLocaleString()}</small></span></button>) : !error && <p className="notification-empty">You’re all caught up.</p>}</section>}
    </div>
  );
}

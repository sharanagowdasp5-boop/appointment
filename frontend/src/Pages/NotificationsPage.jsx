import { useEffect, useState } from "react";
import { api } from "../api/client";

export default function NotificationsPage() {
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const refresh = async () => {
    setError("");
    try {
      const { notifications: items } = await api("/notifications");
      setNotifications(items || []);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void refresh(); }, []);

  const markRead = async (item) => {
    if (item.readAt) return;
    setError("");
    try {
      const { notification } = await api(`/notifications/${item._id}/read`, { method: "PATCH" });
      setNotifications((current) => current.map((entry) => entry._id === item._id ? notification : entry));
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  const markAllRead = async () => {
    const unreadItems = notifications.filter((item) => !item.readAt);
    const results = await Promise.allSettled(unreadItems.map((item) => api(`/notifications/${item._id}/read`, { method: "PATCH" })));
    const updatedById = new Map(results.filter((item) => item.status === "fulfilled").map((item) => [item.value.notification._id, item.value.notification]));
    setNotifications((current) => current.map((item) => updatedById.get(item._id) || item));
    const failed = results.filter((item) => item.status === "rejected").length;
    if (failed) setError(`${failed} notification${failed === 1 ? "" : "s"} could not be marked read. Please retry.`);
    else if (unreadItems.length) setNotice("All notifications marked as read.");
  };

  const unreadCount = notifications.filter((item) => !item.readAt).length;

  return (
    <div className="patient-notifications-page">
      <header className="patient-page-heading patient-notifications-heading">
        <div><span className="patient-eyebrow">STAY UP TO DATE</span><h1>Notifications</h1><p>Appointment and payment updates for your account.</p></div>
        <button className="button button-outline button-small" type="button" disabled={!unreadCount} onClick={markAllRead}>Mark all read</button>
      </header>
      {error && <div className="inline-error error-banner" role="alert">{error}<button type="button" className="text-link" onClick={() => void refresh()}>Retry</button></div>}
      {notice && <div className="success-banner" role="status">{notice}</div>}
      {loading ? <div className="patient-record-skeletons"><i /><i /><i /></div> : notifications.length ? (
        <div className="patient-notification-list">
          {notifications.map((item) => <article className={`patient-notification-card${item.readAt ? "" : " unread"}`} key={item._id}>
            <span className={`patient-notification-icon notification-${item.type}`}>{item.type === "payment" ? "₹" : item.type === "appointment" ? "◷" : "i"}</span>
            <div><strong>{item.title}</strong><p>{item.message}</p><small>{new Date(item.createdAt).toLocaleString()}</small></div>
            {!item.readAt && <button type="button" className="patient-mark-read" onClick={() => markRead(item)}>Mark read</button>}
          </article>)}
        </div>
      ) : <div className="patient-empty-state"><span>♧</span><strong>You’re all caught up</strong><p>Important updates for your visits will appear here.</p></div>}
    </div>
  );
}

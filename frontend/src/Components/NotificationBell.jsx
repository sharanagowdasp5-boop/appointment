import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, m } from "framer-motion";
import { api } from "../api/client";
import useAppointmentUpdates from "../hooks/useAppointmentUpdates";

export default function NotificationBell({ user }) {
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [pulseCycle, setPulseCycle] = useState(0);
  const [isBursting, setIsBursting] = useState(false);
  const [freshIds, setFreshIds] = useState(() => new Set());

  const wrapRef = useRef(null);
  const initializedRef = useRef(false);
  const knownIdsRef = useRef(new Set());
  const mountedRef = useRef(true);
  const burstTimerRef = useRef(null);
  const freshTimerRef = useRef(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      window.clearTimeout(burstTimerRef.current);
      window.clearTimeout(freshTimerRef.current);
    };
  }, []);

  const loadNotifications = useCallback(async ({ silent = false } = {}) => {
    if (!user?.id) {
      if (mountedRef.current) {
        setNotifications([]);
        setLoading(false);
        setError("");
      }
      initializedRef.current = false;
      knownIdsRef.current = new Set();
      return;
    }

    if (!silent && mountedRef.current) {
      setLoading(true);
    }

    try {
      const { notifications: items = [] } = await api("/notifications");
      if (!mountedRef.current) return;

      const incoming = Array.isArray(items) ? items : [];
      if (!initializedRef.current) {
        knownIdsRef.current = new Set(incoming.map((item) => item._id));
        initializedRef.current = true;
      } else {
        const arrivedUnread = incoming.filter(
          (item) => !item.readAt && !knownIdsRef.current.has(item._id),
        );
        for (const item of incoming) {
          knownIdsRef.current.add(item._id);
        }

        if (arrivedUnread.length > 0) {
          setPulseCycle((count) => count + 1);
          setIsBursting(true);
          setFreshIds(new Set(arrivedUnread.map((item) => item._id)));

          window.clearTimeout(burstTimerRef.current);
          window.clearTimeout(freshTimerRef.current);
          burstTimerRef.current = window.setTimeout(() => {
            if (mountedRef.current) setIsBursting(false);
          }, 3400);
          freshTimerRef.current = window.setTimeout(() => {
            if (mountedRef.current) setFreshIds(new Set());
          }, 4200);
        }
      }

      setNotifications(incoming);
      setError("");
    } catch (requestError) {
      if (mountedRef.current && !silent) {
        setError(requestError.message);
      }
    } finally {
      if (mountedRef.current && !silent) {
        setLoading(false);
      }
    }
  }, [user?.id]);

  useEffect(() => {
    initializedRef.current = false;
    knownIdsRef.current = new Set();
    setFreshIds(new Set());
    setIsBursting(false);
    void loadNotifications({ silent: false });
  }, [loadNotifications]);

  const handleRealtimeUpdate = useCallback(() => {
    if (!user?.id) return;
    void loadNotifications({ silent: true });
  }, [loadNotifications, user?.id]);

  useAppointmentUpdates(handleRealtimeUpdate);

  useEffect(() => {
    if (!open) return undefined;
    const handleOutsideClick = (event) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };
    window.addEventListener("pointerdown", handleOutsideClick);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("pointerdown", handleOutsideClick);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const markRead = async (item) => {
    if (item.readAt) return;
    setError("");
    try {
      const { notification } = await api(`/notifications/${item._id}/read`, { method: "PATCH" });
      setNotifications((current) => current.map((entry) => (entry._id === item._id ? notification : entry)));
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  const unread = notifications.filter((item) => !item.readAt).length;

  const markAllRead = async () => {
    setError("");
    const results = await Promise.allSettled(
      notifications.filter((item) => !item.readAt).map(async (item) => {
        const { notification } = await api(`/notifications/${item._id}/read`, { method: "PATCH" });
        return notification;
      }),
    );
    const updated = results.filter((result) => result.status === "fulfilled").map((result) => result.value);
    if (updated.length) {
      const byId = new Map(updated.map((item) => [item._id, item]));
      setNotifications((current) => current.map((item) => byId.get(item._id) || item));
    }
    const failedCount = results.filter((result) => result.status === "rejected").length;
    if (failedCount) {
      setError(`${failedCount} notification${failedCount === 1 ? "" : "s"} could not be marked read. Please try again.`);
    }
  };

  const togglePopover = () => {
    setOpen((prev) => {
      const next = !prev;
      if (next) {
        setIsBursting(false);
        void loadNotifications({ silent: true });
      }
      return next;
    });
  };

  return (
    <div className="notification-wrap" id="notifications" ref={wrapRef}>
      <button
        type="button"
        className={`notification-button${isBursting ? " has-new-alert" : ""}`}
        onClick={togglePopover}
        aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`}
        aria-expanded={open}
      >
        <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
          <path d="M10 21h4" />
        </svg>
        <AnimatePresence>
          {unread > 0 && (
            <m.span
              key={`badge-${pulseCycle}`}
              className={`notification-badge${isBursting ? " is-bursting" : ""}`}
              initial={{ scale: 0.55, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.45, opacity: 0 }}
              transition={{ type: "spring", stiffness: 460, damping: 24 }}
            >
              {unread > 9 ? "9+" : unread}
            </m.span>
          )}
        </AnimatePresence>
      </button>

      <AnimatePresence>
        {open && (
          <m.section
            className="notification-popover"
            aria-label="Notifications"
            initial={{ opacity: 0, y: -12, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.97 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          >
            <div className="notification-heading">
              <strong>Notifications</strong>
              <div className="notification-heading-actions">
                <button type="button" className="notification-mark-all" onClick={markAllRead} disabled={!unread}>
                  Mark all read
                </button>
                <button type="button" onClick={() => setOpen(false)} aria-label="Close notifications">
                  ×
                </button>
              </div>
            </div>
            {error && <p className="chat-error" role="alert">{error}</p>}
            {loading ? (
              <p className="notification-empty">Loading notifications…</p>
            ) : notifications.length ? (
              <div className="notification-list">
                {notifications.map((item, index) => (
                  <m.button
                    key={item._id}
                    type="button"
                    className={`notification-item${item.readAt ? "" : " unread"}${freshIds.has(item._id) ? " is-new" : ""}`}
                    onClick={() => markRead(item)}
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{
                      duration: 0.18,
                      delay: Math.min(index * 0.025, 0.15),
                      ease: [0.16, 1, 0.3, 1],
                    }}
                  >
                    <span className="notification-dot" />
                    <span>
                      <strong>{item.title}</strong>
                      <small>{item.message}</small>
                      <small>{new Date(item.createdAt).toLocaleString()}</small>
                    </span>
                  </m.button>
                ))}
              </div>
            ) : (
              !error && <p className="notification-empty">You’re all caught up.</p>
            )}
          </m.section>
        )}
      </AnimatePresence>
    </div>
  );
}

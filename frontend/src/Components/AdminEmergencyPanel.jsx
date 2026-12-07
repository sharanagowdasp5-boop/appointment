import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from "react";
import { io } from "socket.io-client";
import { API_ORIGIN, api } from "../api/client";

const LocationMap = lazy(() => import("./LocationMap.jsx"));

const statusActions = {
  requested: [["acknowledged", "Acknowledge"], ["closed", "Close request"]],
  acknowledged: [["in-progress", "Start response"], ["closed", "Close request"]],
  "in-progress": [["closed", "Close request"]],
  closed: [],
};

function formatRequestTime(value) {
  return new Date(value).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export default function AdminEmergencyPanel() {
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [updatingId, setUpdatingId] = useState("");
  const [connection, setConnection] = useState("connecting");

  const refreshRequests = useCallback(async () => {
    try {
      const { requests: items } = await api("/emergency/requests");
      setRequests(items || []);
      setError("");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const refresh = () => {
      if (active) void refreshRequests();
    };
    const token = localStorage.getItem("medibook-token");
    const socket = io(API_ORIGIN || window.location.origin, { auth: { token } });
    const interval = window.setInterval(refresh, 30000);

    socket.on("connect", () => setConnection("live"));
    socket.on("disconnect", () => setConnection("polling"));
    socket.on("connect_error", () => setConnection("polling"));
    socket.on("emergency:new", refresh);
    socket.on("emergency:update", refresh);
    refresh();

    return () => {
      active = false;
      window.clearInterval(interval);
      socket.disconnect();
    };
  }, [refreshRequests]);

  const mappedRequests = useMemo(() => requests.filter((request) => (
    Number.isFinite(request.location?.latitude) && Number.isFinite(request.location?.longitude)
  )), [requests]);
  const mapCenter = mappedRequests.length
    ? [mappedRequests[0].location.latitude, mappedRequests[0].location.longitude]
    : null;

  const updateStatus = async (requestId, status) => {
    setError("");
    setNotice("");
    setUpdatingId(requestId);
    try {
      await api(`/emergency/requests/${requestId}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      setNotice(`Emergency request ${status === "closed" ? "closed" : `updated to ${status}`}.`);
      await refreshRequests();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setUpdatingId("");
    }
  };

  const activeCount = requests.filter((request) => request.status !== "closed").length;

  return (
    <section className="staff-card admin-emergency-panel" id="admin-emergencies">
      <div className="staff-section-heading">
        <div>
          <h2>Emergency requests</h2>
          <p>Review patient-shared locations and update request status. Status updates do not dispatch an ambulance.</p>
        </div>
        <div className="emergency-panel-actions">
          <span className="appointment-count">{activeCount} active</span>
          <span className={`emergency-live-status emergency-live-${connection}`} role="status">
            <span aria-hidden="true" />{connection === "live" ? "Live updates" : "Auto-refresh"}
          </span>
          <button type="button" className="subtle-button" onClick={() => void refreshRequests()} disabled={loading}>Refresh</button>
        </div>
      </div>

      {error && <p className="inline-error" role="alert">{error}</p>}
      {notice && <p className="success-banner" role="status">{notice}</p>}

      {mapCenter && (
        <Suspense fallback={<div className="loading-line">Loading emergency map…</div>}>
          <LocationMap
            className="admin-emergency-map"
            center={mapCenter}
            zoom={11}
            fitBounds={mappedRequests.length > 1}
            markers={mappedRequests.map((request) => ({
              id: request._id,
              position: [request.location.latitude, request.location.longitude],
              title: `${request.type} request`,
              details: `${request.requester?.name || request.patientName || "Patient"} · ${request.status}`,
              color: request.status === "closed" ? "#8b9b95" : "#d9534f",
              radius: request.status === "closed" ? 6 : 9,
            }))}
          />
        </Suspense>
      )}

      {loading && <p className="loading-line">Loading emergency requests…</p>}
      {!loading && requests.length === 0 && !error && <p className="muted-copy">No emergency requests have been received.</p>}

      <div className="admin-emergency-list">
        {requests.map((request) => {
          const requesterName = request.requester?.name || request.patientName || "Patient";
          const phone = request.requester?.phone || request.phone;
          return (
            <article className="admin-emergency-item" key={request._id}>
              <div className="admin-emergency-copy">
                <div className="admin-emergency-title">
                  <strong>{request.type.replaceAll("-", " ")}</strong>
                  <span className={`status-pill status-${request.status}`}>{request.status}</span>
                </div>
                <span>{requesterName}{phone ? ` · ${phone}` : ""}</span>
                <small>{formatRequestTime(request.createdAt)}{request.hospital?.name ? ` · ${request.hospital.name}` : ""}</small>
                <small>Shared location: {request.location.latitude.toFixed(5)}, {request.location.longitude.toFixed(5)}</small>
                {request.note && <p>{request.note}</p>}
              </div>
              <div className="admin-emergency-actions">
                <a
                  className="subtle-button"
                  href={`https://www.openstreetmap.org/?mlat=${request.location.latitude}&mlon=${request.location.longitude}#map=16/${request.location.latitude}/${request.location.longitude}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  Open map
                </a>
                {phone && <a className="subtle-button" href={`tel:${phone}`}>Call patient</a>}
                {(statusActions[request.status] || []).map(([status, label]) => (
                  <button
                    className="subtle-button"
                    type="button"
                    key={status}
                    disabled={Boolean(updatingId)}
                    onClick={() => void updateStatus(request._id, status)}
                  >
                    {updatingId === request._id ? "Updating…" : label}
                  </button>
                ))}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}

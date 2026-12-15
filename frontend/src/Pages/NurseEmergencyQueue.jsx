import { useCallback, useEffect, useState } from "react";
import { api } from "../api/client";

const nextStatus = {
  requested: "acknowledged",
  acknowledged: "in-progress",
  "in-progress": "closed",
};

export default function NurseEmergencyQueue() {
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const result = await api("/emergency/requests");
      setRequests(result.requests || []);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const updateStatus = async (request) => {
    const status = nextStatus[request.status];
    if (!status) return;
    setBusyId(request._id);
    setError("");
    setNotice("");
    try {
      await api(`/emergency/requests/${request._id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      setNotice(`Request status updated to ${status}.`);
      await refresh();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusyId("");
    }
  };

  return <main className="staff-page">
    <header className="page-intro"><span className="eyebrow">HOSPITAL OPERATIONS</span><h1>Emergency queue</h1><p>Review emergency requests for your assigned hospital and update their response status.</p></header>
    {error && <div className="inline-error" role="alert">{error}</div>}
    {notice && <div className="success-banner" role="status">{notice}</div>}
    <section className="staff-card">
      <div className="staff-section-heading"><div><h2>Emergency requests</h2><p>Request location and status are operational data; medical records are not shown here.</p></div><button type="button" className="button button-outline" onClick={() => void refresh()} disabled={loading}>Refresh</button></div>
      {loading ? <p className="loading-line">Loading emergency requests…</p> : requests.map((request) => <div className="staff-row" key={request._id}>
        <span><strong>{request.type === "sos" ? "SOS request" : "Assistance request"}</strong><small>{request.hospital?.name || "Assigned hospital"} · {new Date(request.createdAt).toLocaleString()}</small></span>
        <span className={`status-pill status-${request.status}`}>{request.status}</span>
        {nextStatus[request.status] && <button type="button" className="subtle-button" onClick={() => void updateStatus(request)} disabled={Boolean(busyId)}>{busyId === request._id ? "Updating…" : `Mark ${nextStatus[request.status]}`}</button>}
      </div>)}
      {!loading && !requests.length && <p className="muted-copy">No emergency requests for this hospital.</p>}
    </section>
  </main>;
}

import { useCallback, useEffect, useState } from "react";
import { api } from "../api/client";

const labels = {
  pending: "Pending",
  under_review: "Under Review",
  approved: "Approved",
  confirmed: "Confirmed",
  rejected: "Rejected",
  cancelled: "Cancelled",
  completed: "Completed",
};

const roomLabels = {
  general_ward: "General Ward",
  semi_private: "Semi-Private",
  private_room: "Private Room",
  deluxe_room: "Deluxe",
  icu_room: "ICU",
  maternity_room: "Maternity",
  pediatric_room: "Pediatric",
};
const money = (value) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(value || 0);

export default function AdmissionManagement() {
  const [bookings, setBookings] = useState([]);
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const query = status ? `?status=${encodeURIComponent(status)}` : "";
      const result = await api(`/admissions/bookings${query}`);
      setBookings(result.bookings || []);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, [status]);

  useEffect(() => { void refresh(); }, [refresh]);

  const act = async (booking, action, payload) => {
    setBusy(booking._id);
    setError("");
    try {
      await api(`/admissions/bookings/${booking._id}${action}`, {
        method: payload ? "PATCH" : "POST",
        ...(payload ? { body: JSON.stringify(payload) } : {}),
      });
      setNotice(`Request ${booking.bookingId} updated.`);
      await refresh();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy("");
    }
  };

  return <main className="admission-management-page">
    <header className="patient-admissions-heading"><div><span className="admission-eyebrow">RECEPTION & ADMIN</span><h1>Admission requests</h1><p>Verify patient requests, recheck current inventory, allocate a bed on approval, and record admission or discharge.</p></div><button type="button" className="admission-button admission-button-light" onClick={() => void refresh()} disabled={loading}>Refresh</button></header>
    <div className="admission-staff-filter"><label>Filter by status<select value={status} onChange={(event) => setStatus(event.target.value)}><option value="">All requests</option>{Object.entries(labels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><span>Patients’ pending requests do not reserve beds.</span></div>
    {error && <div className="admission-error" role="alert">{error}<button type="button" onClick={() => void refresh()}>Retry</button></div>}
    {notice && <div className="admission-notice" role="status">{notice}<button type="button" onClick={() => setNotice("")}>×</button></div>}
    {loading ? <div className="admission-loading">Loading requests…</div> : bookings.length ? <section className="admission-booking-list">
      {bookings.map((booking) => <article className="admission-booking-card" key={booking._id}>
        <div className="admission-booking-heading"><div><span className="admission-eyebrow">{booking.bookingId}</span><h2>{booking.patient?.user?.name || booking.patientDetails?.name || "Patient"} · {booking.hospital?.name || "Hospital"}</h2><p>{roomLabels[booking.roomType] || booking.roomType} · {booking.bedType} bed · Admission {new Date(booking.requestedAdmissionDate).toLocaleDateString()}</p></div><span className={`admission-status admission-status-${booking.status}`}>{labels[booking.status] || booking.status}</span></div>
        <div className="admission-booking-facts"><span>Contact <strong>{booking.patientDetails?.phone || booking.patient?.phone || booking.patient?.user?.phone || "Not provided"}</strong></span><span>Patient age <strong>{booking.patient?.age || "Not recorded"}</strong></span><span>Estimated charges <strong>{money(booking.estimatedCost)}</strong></span><span>Matching beds available now <strong>{booking.currentAvailableBeds ?? "—"}</strong></span>{booking.room && <span>Room / bed <strong>{booking.room.roomNumber} / {booking.bed?.bedNumber}</strong></span>}</div>
        <p className="admission-reason"><strong>Admission reason:</strong> {booking.admissionReason}</p>
        <div className="admission-staff-actions">
          {booking.status === "pending" && <button className="admission-button admission-button-light" disabled={Boolean(busy)} onClick={() => void act(booking, "/status", { status: "under_review", note: "Patient information being verified." })}>Start review</button>}
          {["pending", "under_review", "approved"].includes(booking.status) && <button className="admission-button admission-button-danger" disabled={Boolean(busy)} onClick={() => { if (window.confirm(`Reject request ${booking.bookingId}?`)) void act(booking, "/status", { status: "rejected", note: "Request rejected by hospital staff." }); }}>Reject</button>}
          {["pending", "under_review"].includes(booking.status) && <button className="admission-button admission-button-primary" disabled={Boolean(busy)} onClick={() => void act(booking, "/approve")}>Approve & allocate bed</button>}
          {booking.status === "approved" && <button className="admission-button admission-button-primary" disabled={Boolean(busy)} onClick={() => { if (window.confirm(`Confirm patient admission for ${booking.bookingId}?`)) void act(booking, "/confirm"); }}>Confirm admission</button>}
          {booking.status === "confirmed" && <button className="admission-button admission-button-primary" disabled={Boolean(busy)} onClick={() => { if (window.confirm(`Discharge patient for ${booking.bookingId} and release the bed?`)) void act(booking, "/discharge"); }}>Record discharge</button>}
          {busy === booking._id && <span className="admission-muted">Updating…</span>}
        </div>
      </article>)}
    </section> : <div className="admission-empty"><strong>No admission requests</strong><p>New patient requests will appear here.</p></div>}
  </main>;
}

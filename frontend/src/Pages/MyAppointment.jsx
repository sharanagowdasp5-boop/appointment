import { useCallback, useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { api, formatDate, hospitalDate } from "../lib/api";
import { useApp } from "../Context/AppContext";
import PatientCareHub from "../Components/PatientCareHub";
import DoctorImage from "../Components/DoctorImage";

const activeStatuses = ["pending", "confirmed", "checked-in", "in-consultation"];
const changeableStatuses = ["pending", "confirmed"];
const appointmentStatuses = ["pending", "confirmed", "checked-in", "in-consultation", "completed", "cancelled", "rejected"];
const statusLabels = {
  "checked-in": "Checked in",
  "in-consultation": "In consultation",
};

function formatStatus(status) {
  return statusLabels[status] || `${status.charAt(0).toUpperCase()}${status.slice(1)}`;
}

function loadRazorpay() {
  return new Promise((resolve, reject) => {
    if (window.Razorpay) return resolve();
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Secure payment checkout could not be loaded."));
    document.body.appendChild(script);
  });
}

function csvCell(value) {
  let text = value == null ? "" : String(value);
  if (/^[\s]*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

export default function MyAppointment() {
  const [appointments, setAppointments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [rescheduling, setRescheduling] = useState("");
  const [rescheduleDate, setRescheduleDate] = useState("");
  const [rescheduleSlot, setRescheduleSlot] = useState("");
  const [slots, setSlots] = useState([]);
  const [feedbackFor, setFeedbackFor] = useState("");
  const [rating, setRating] = useState("5");
  const [comment, setComment] = useState("");
  const [reviewed, setReviewed] = useState([]);
  const [appointmentView, setAppointmentView] = useState("all");
  const [appointmentSearch, setAppointmentSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const { user } = useApp();
  const location = useLocation();
  const upcomingAppointments = appointments.filter((item) => activeStatuses.includes(item.status));
  const historyAppointments = appointments.filter((item) => !activeStatuses.includes(item.status));
  const viewAppointments = appointmentView === "upcoming"
    ? upcomingAppointments
    : appointmentView === "history"
      ? historyAppointments
      : appointments;
  const visibleAppointments = viewAppointments
    .filter((item) => {
      const doctor = item.doctor || {};
      const searchText = `${item._id} ${doctor.name || ""} ${doctor.speciality || ""} ${doctor.hospital?.name || ""} ${item.status} ${formatStatus(item.status)} ${item.paymentStatus || ""} ${formatDate(item.date)} ${item.slot || ""}`.toLowerCase();
      return searchText.includes(appointmentSearch.trim().toLowerCase())
        && (!statusFilter || item.status === statusFilter);
    });

  const refresh = useCallback(async () => {
    try {
      const { appointments: results } = await api("/appointments/me");
      setAppointments(results || []);
      setError("");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
    if (location.state?.booked) setNotice("Your appointment request was sent. We’ll notify you when the doctor responds.");
  }, [refresh, location.state]);

  const cancel = async (id) => {
    if (!window.confirm("Cancel this appointment?")) return;
    setError("");
    try {
      await api(`/appointments/${id}/cancel`, { method: "PATCH" });
      setNotice("Your appointment was cancelled.");
      await refresh();
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  const startReschedule = async (appointment) => {
    setRescheduling(appointment._id);
    setRescheduleDate(new Date(appointment.date).toISOString().slice(0, 10));
    setRescheduleSlot("");
    setSlots([]);
  };

  const findNewSlots = async () => {
    if (!rescheduleDate) return;
    setError("");
    try {
      const result = await api(`/doctors/${appointments.find((item) => item._id === rescheduling)?.doctor?._id}/availability?from=${rescheduleDate}&to=${rescheduleDate}`);
      setSlots((result.availability?.[0]?.slots || []).filter((slot) => !slot.isBooked));
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  const reschedule = async () => {
    setError("");
    try {
      await api(`/appointments/${rescheduling}/reschedule`, { method: "PATCH", body: JSON.stringify({ date: rescheduleDate, slot: rescheduleSlot }) });
      setRescheduling("");
      setNotice("Your appointment has been rescheduled.");
      await refresh();
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  const pay = async (appointment) => {
    setError("");
    try {
      const { order, keyId } = await api("/payments/order", { method: "POST", body: JSON.stringify({ appointmentId: appointment._id }) });
      await loadRazorpay();
      const checkout = new window.Razorpay({
        key: keyId,
        amount: order.amount,
        currency: order.currency,
        name: "MediBook Health",
        description: `Consultation with ${appointment.doctor?.name || "your doctor"}`,
        order_id: order.id,
        prefill: { name: user?.name || "", email: user?.email || "" },
        theme: { color: "#177b72" },
        handler: async (response) => {
          try {
            await api("/payments/verify", { method: "POST", body: JSON.stringify({ appointmentId: appointment._id, ...response }) });
            setNotice("Payment received. Your appointment is paid.");
            await refresh();
          } catch (requestError) {
            setError(requestError.message);
          }
        },
      });
      checkout.on("payment.failed", (response) => setError(response.error?.description || "Payment could not be completed."));
      checkout.open();
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  const submitFeedback = async (appointmentId) => {
    setError("");
    try {
      await api("/reviews", { method: "POST", body: JSON.stringify({ appointmentId, rating: Number(rating), comment }) });
      setReviewed((current) => [...current, appointmentId]);
      setFeedbackFor("");
      setComment("");
      setNotice("Thank you for sharing feedback with your care team.");
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  const exportVisibleAppointments = () => {
    const header = ["Appointment ID", "Doctor", "Specialty", "Hospital", "Date", "Time", "Status", "Fee (INR)", "Payment status"];
    const rows = visibleAppointments.map((item) => [
      item._id,
      item.doctor?.name,
      item.doctor?.speciality,
      item.doctor?.hospital?.name,
      new Date(item.date).toISOString().slice(0, 10),
      item.slot,
      item.status,
      item.amount ?? item.doctor?.fees,
      item.paymentStatus,
    ]);
    const csv = [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `medibook-appointments-${appointmentView}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="appointments-page">
      <div className="page-intro appointment-intro appointment-page-intro"><div><span className="eyebrow">YOUR HEALTH, ORGANIZED</span><h1>My appointments</h1><p>Keep track of upcoming visits and your care history.</p></div><Link className="button button-primary book-visit-cta" to="/doctors">Book an appointment <span className="button-arrow" aria-hidden="true">→</span></Link></div>
      {notice && <div className="success-banner" role="status"><span>✓</span>{notice}<button onClick={() => setNotice("")} aria-label="Dismiss">×</button></div>}
      {error && <div className="inline-error error-banner" role="alert">{error}</div>}
      <div className="appointment-summary"><div><span className="summary-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="16" rx="2.5" /><path d="M7.5 3.5v3M16.5 3.5v3M3.5 9.5h17M8 13h3M8 16.5h5" /></svg></span><span><strong>{upcomingAppointments.length}</strong><small>Upcoming visits</small></span></div><div><span className="summary-icon mint-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4.5 4.5L19 7" /></svg></span><span><strong>{historyAppointments.filter((item) => item.status === "completed").length}</strong><small>Completed visits</small></span></div><span className="summary-privacy">Your health information is private</span></div>
      <div className="appointment-list-tools">
        <label className="directory-search appointment-search"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.8" /><path d="m16 16 4.2 4.2" /></svg><input value={appointmentSearch} onChange={(event) => { setAppointmentSearch(event.target.value); if (event.target.value.trim()) setAppointmentView("all"); }} aria-label="Search all appointments" placeholder="Search doctor, hospital, status, date, or ID" />{appointmentSearch && <button className="directory-search-clear" type="button" onClick={() => setAppointmentSearch("")} aria-label="Clear appointment search">×</button>}</label>
        <label className="select-wrap appointment-status-filter"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M7 12h10m-7 6h4" /></svg><span className="sr-only">Filter appointments by status</span><select aria-label="Filter appointments by status" value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value); setAppointmentView("all"); }}><option value="">All statuses</option>{appointmentStatuses.map((status) => <option value={status} key={status}>{formatStatus(status)}</option>)}</select><span aria-hidden="true">⌄</span></label>
        <button type="button" className="button button-outline button-small appointment-export-button" disabled={!visibleAppointments.length} onClick={exportVisibleAppointments}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m-4-4 4 4 4-4M5 17v3h14v-3" /></svg>Export CSV</button>
      </div>
      <p className="appointment-export-note" aria-live="polite">Showing {visibleAppointments.length} of {viewAppointments.length} visits · Search includes status, date, and visit details.</p>
      <div className="appointments-heading appointment-list-heading">
        <div><h2>{appointmentView === "upcoming" ? "Your upcoming visits" : appointmentView === "history" ? "Visit history" : "All your appointments"}</h2><p>{appointmentView === "upcoming" ? "Manage your next steps in care." : appointmentView === "history" ? "Review completed, cancelled, and declined visits." : "Search and review visits across every status."}</p></div>
        <div className="appointment-view-switch" role="group" aria-label="Choose appointment list">
          <button type="button" aria-pressed={appointmentView === "all"} onClick={() => setAppointmentView("all")}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16M4 12h16M4 19h16" /></svg>All <span>{appointments.length}</span></button>
          <button type="button" aria-pressed={appointmentView === "upcoming"} onClick={() => setAppointmentView("upcoming")}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 7v5l3 2M21 12a9 9 0 1 1-2.64-6.36" /></svg>Upcoming <span>{upcomingAppointments.length}</span></button>
          <button type="button" aria-pressed={appointmentView === "history"} onClick={() => setAppointmentView("history")}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5m4-1v5l3 2" /></svg>History <span>{historyAppointments.length}</span></button>
        </div>
      </div>
      {loading ? <div className="loading-line">Loading your appointments…</div> : visibleAppointments.length ? (
        <div className="appointment-list">
          {visibleAppointments.map((appointment, index) => {
            const doctor = appointment.doctor || {};
            const canManage = changeableStatuses.includes(appointment.status);
            return (
              <article className="appointment-card" key={appointment._id} style={{ animationDelay: `${Math.min(index, 8) * 45}ms` }}>
                <div className="appointment-doctor"><DoctorImage src={doctor.image} name={doctor.name || "Your clinician"} alt="" /><div><strong>{doctor.name || "Your clinician"}</strong><p>{doctor.speciality || "Specialist"} <span>·</span> {doctor.hospital?.name || "MediBook Health"}</p><span className={`status-pill status-${appointment.status}`}>{formatStatus(appointment.status)}</span></div></div>
                <div className="appointment-details"><span><small>DATE & TIME</small><strong>{formatDate(appointment.date)} · {appointment.slot}</strong></span><span><small>VISIT TYPE</small><strong>{appointment.visitType || "In-person"}</strong></span><span><small>PAYMENT</small><strong>{appointment.paymentStatus === "paid" ? "Paid" : appointment.status === "confirmed" ? `₹${appointment.amount ?? doctor.fees ?? 750} · due` : "Available after confirmation"}</strong></span></div>
                {(canManage || appointment.status === "completed") && (
                  <div className="appointment-actions">
                    {canManage && (
                      <>
                        <button className="button button-outline button-small" onClick={() => startReschedule(appointment)}><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="16" rx="2.5" /><path d="M7.5 3.5v3M16.5 3.5v3M3.5 9.5h17M8 13h3" /></svg>Reschedule</button>
                        <button className="subtle-button" onClick={() => cancel(appointment._id)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>Cancel visit</button>
                        {appointment.status === "confirmed" && appointment.paymentStatus !== "paid" && <button className="button button-primary button-small" onClick={() => pay(appointment)}><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 10h18m-14 5h3" /></svg>Pay now</button>}
                      </>
                    )}
                    {appointment.status === "completed" && !reviewed.includes(appointment._id) && (
                      <button className="button button-outline button-small" onClick={() => { setFeedbackFor(feedbackFor === appointment._id ? "" : appointment._id); setRating("5"); }}>
                        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9L12 3Z" /></svg>Leave feedback
                      </button>
                    )}
                    {appointment.status === "completed" && reviewed.includes(appointment._id) && <span className="review-thanks">✓ Feedback shared</span>}
                  </div>
                )}
                {rescheduling === appointment._id && (
                  <div className="reschedule-panel">
                    <label>New date<input type="date" min={hospitalDate(0, doctor.hospital?.timeZone)} value={rescheduleDate} onChange={(event) => { setRescheduleDate(event.target.value); setSlots([]); setRescheduleSlot(""); }} /></label>
                    <button className="button button-outline button-small" onClick={findNewSlots}>Check times</button>
                    {slots.length > 0 && <label>Available time<select value={rescheduleSlot} onChange={(event) => setRescheduleSlot(event.target.value)}><option value="">Select a time</option>{slots.map((item) => <option key={item.startAt}>{item.startAt}</option>)}</select></label>}
                    <button disabled={!rescheduleSlot} className="button button-primary button-small" onClick={reschedule}>Save new time</button>
                    <button className="subtle-button" onClick={() => setRescheduling("")}>Close</button>
                  </div>
                )}
                {feedbackFor === appointment._id && (
                  <div className="reschedule-panel feedback-panel">
                    <label>Your rating<select value={rating} onChange={(event) => setRating(event.target.value)}>{[5, 4, 3, 2, 1].map((score) => <option key={score} value={score}>{score} star{score === 1 ? "" : "s"}</option>)}</select></label>
                    <label className="feedback-comment">Share a note (optional)<input maxLength="1000" value={comment} onChange={(event) => setComment(event.target.value)} placeholder="How was your visit?" /></label>
                    <button className="button button-primary button-small" onClick={() => submitFeedback(appointment._id)}>Submit feedback</button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      ) : <div className="empty-state"><span className="empty-icon">{appointmentSearch || statusFilter ? "⌕" : appointmentView === "upcoming" ? "♡" : "✓"}</span><strong>{appointmentSearch || statusFilter ? "No visits match these filters" : appointmentView === "upcoming" ? "No upcoming visits" : appointmentView === "history" ? "No visit history yet" : "No appointments yet"}</strong><p>{appointmentSearch || statusFilter ? "Try a different search or clear the status filter." : appointmentView === "upcoming" ? "When you request an appointment, it will appear here with its status and next steps." : appointmentView === "history" ? "Completed, cancelled, and declined appointments will appear here." : "Your booked visits will appear here. Search across all statuses whenever you need to find one."}</p>{appointmentSearch || statusFilter ? <button className="text-link" onClick={() => { setAppointmentSearch(""); setStatusFilter(""); setAppointmentView("all"); }}>Clear filters <span className="arrow-inline" aria-hidden="true">→</span></button> : appointmentView !== "history" && <Link className="button button-primary" to="/doctors">Book an appointment <span className="button-arrow" aria-hidden="true">→</span></Link>}</div>}
      <section className="care-tools-section">
        <div className="care-tools-heading"><span className="eyebrow">MORE SUPPORT</span><h2>Explore care near you</h2><p>Find nearby hospitals, see doctor matches, or get emergency guidance.</p></div>
        <PatientCareHub />
      </section>
    </div>
  );
}

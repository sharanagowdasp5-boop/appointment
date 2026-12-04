import { useCallback, useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { api, formatDate, hospitalDate } from "../lib/api";
import { useApp } from "../Context/AppContext";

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
  const { user } = useApp();
  const location = useLocation();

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

  return (
    <div className="appointments-page">
      <div className="page-intro appointment-intro"><span className="eyebrow">YOUR HEALTH, ORGANIZED</span><h1>My appointments</h1><p>Keep track of upcoming visits and your care history.</p></div>
      {notice && <div className="success-banner" role="status"><span>✓</span>{notice}<button onClick={() => setNotice("")} aria-label="Dismiss">×</button></div>}
      {error && <div className="inline-error error-banner" role="alert">{error}</div>}
      <div className="appointment-summary"><div><span className="summary-icon">▣</span><span><strong>{appointments.filter((item) => ["confirmed", "pending"].includes(item.status)).length}</strong><small>Upcoming visits</small></span></div><div><span className="summary-icon mint-icon">✓</span><span><strong>{appointments.filter((item) => item.status === "completed").length}</strong><small>Completed visits</small></span></div><span className="summary-privacy">🔒 Your health information is private</span></div>
      <div className="appointments-heading"><div><h2>Upcoming</h2><p>Your next steps in care</p></div><span className="appointment-count">{appointments.filter((item) => ["confirmed", "pending"].includes(item.status)).length} visits</span></div>
      {loading ? <div className="loading-line">Loading your appointments…</div> : appointments.length ? (
        <div className="appointment-list">
          {appointments.map((appointment) => {
            const doctor = appointment.doctor || {};
            const upcoming = ["confirmed", "pending"].includes(appointment.status);
            return (
              <article className="appointment-card" key={appointment._id}>
                <div className="appointment-doctor"><img src={doctor.image || ""} alt="" /><div><strong>{doctor.name || "Your clinician"}</strong><p>{doctor.speciality || "Specialist"} <span>·</span> {doctor.hospital?.name || "MediBook Health"}</p><span className={`status-pill status-${appointment.status}`}>{appointment.status}</span></div></div>
                <div className="appointment-details"><span><small>DATE & TIME</small><strong>{formatDate(appointment.date)} · {appointment.slot}</strong></span><span><small>VISIT TYPE</small><strong>{appointment.visitType || "In-person"}</strong></span><span><small>PAYMENT</small><strong>{appointment.paymentStatus === "paid" ? "Paid" : appointment.status === "confirmed" ? `₹${appointment.amount ?? doctor.fees ?? 750} · due` : "Available after confirmation"}</strong></span></div>
                {(upcoming || appointment.status === "completed") && (
                  <div className="appointment-actions">
                    {upcoming && (
                      <>
                        <button className="button button-outline button-small" onClick={() => startReschedule(appointment)}>Reschedule</button>
                        <button className="subtle-button" onClick={() => cancel(appointment._id)}>Cancel visit</button>
                        {appointment.status === "confirmed" && appointment.paymentStatus !== "paid" && <button className="button button-primary button-small" onClick={() => pay(appointment)}>Pay now</button>}
                      </>
                    )}
                    {appointment.status === "completed" && !reviewed.includes(appointment._id) && (
                      <button className="button button-outline button-small" onClick={() => { setFeedbackFor(feedbackFor === appointment._id ? "" : appointment._id); setRating("5"); }}>
                        Leave feedback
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
      ) : <div className="empty-state"><span className="empty-icon">♡</span><strong>Nothing on your calendar yet</strong><p>When you book a visit, you’ll find it here. Your next step toward better care is just a click away.</p><a className="button button-primary" href="/doctors">Find a doctor <span>→</span></a></div>}
    </div>
  );
}

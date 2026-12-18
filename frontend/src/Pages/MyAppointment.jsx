import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useLocation } from "react-router-dom";
import { QRCodeSVG } from "qrcode.react";
import { ArrowRight, CalendarCheck2, CheckCircle2, Search, X } from "lucide-react";
import { useApp } from "../contexts/AppContext";
import { api, formatDate, hospitalDate } from "../api/client";
import { appointmentQrValue } from "../services/appointmentQr";
import PatientCareHub from "../Components/PatientCareHub";
import DoctorImage from "../Components/DoctorImage";
import useAppointmentUpdates from "../hooks/useAppointmentUpdates";

const activeStatuses = ["pending", "confirmed", "checked-in", "in-consultation"];
const queueEligibleStatuses = ["confirmed", "checked-in", "in-consultation"];
const changeableStatuses = ["pending", "confirmed"];
const appointmentStatuses = ["pending", "confirmed", "checked-in", "in-consultation", "completed", "cancelled", "rejected", "no-show"];
const statusLabels = {
  "checked-in": "Checked in",
  "in-consultation": "In consultation",
  "no-show": "No-show",
};

function formatStatus(status) {
  return statusLabels[status] || `${status.charAt(0).toUpperCase()}${status.slice(1)}`;
}

function queueWaitLabel(appointment, queue) {
  if (appointment.status === "in-consultation") return "In consultation";
  if (queue.isPaused) return "Paused";
  if (appointment.status === "confirmed") {
    return appointment.visitType === "online" ? "Waiting to be called" : "Check in to see estimate";
  }
  return queue.estimatedWaitMinutes === 0 ? "Almost your turn" : `About ${queue.estimatedWaitMinutes} min`;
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

function whatsappBookingUrl(appointment, patientName) {
  const lines = [
    "MediBook appointment booking slip",
    `Patient: ${appointment.patientDetails?.fullName || patientName || "Patient"}`,
    `Doctor: ${appointment.doctor?.name || "Your clinician"}`,
    `Hospital: ${appointment.hospital?.name || appointment.doctor?.hospital?.name || "MediBook Health"}`,
    `Date: ${formatDate(appointment.date)}`,
    `Time: ${appointment.slot} (hospital local time)`,
    `Queue number: ${appointment.queueToken ? `#${appointment.queueToken}` : "Pending"}`,
    `Status: ${formatStatus(appointment.status)}`,
  ];
  const phone = (appointment.patientDetails?.phone || "").replace(/\D/g, "");
  return `https://wa.me/${phone || ""}?text=${encodeURIComponent(lines.join("\n"))}`;
}

export default function MyAppointment() {
  const { user } = useApp();
  const [appointments, setAppointments] = useState([]);
  const [queueSnapshots, setQueueSnapshots] = useState({});
  const [queueErrors, setQueueErrors] = useState({});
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
  const [printDocument, setPrintDocument] = useState(null);
  const [onlinePaymentAvailable, setOnlinePaymentAvailable] = useState(false);
  const location = useLocation();
  const bookingConfirmation = location.state?.bookingConfirmation;
  const whatsappDeliveryStatus = location.state?.whatsappDelivery?.status;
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
      const currentAppointments = results || [];
      const queueAppointments = currentAppointments.filter((appointment) => (
        queueEligibleStatuses.includes(appointment.status)
        && new Date(appointment.date).toISOString().slice(0, 10) === hospitalDate(0, appointment.doctor?.hospital?.timeZone || "Asia/Kolkata")
      ));
      const queueResults = await Promise.all(queueAppointments.map(async (appointment) => {
        try {
          const result = await api(`/appointments/${appointment._id}/queue`);
          return { appointmentId: appointment._id, queue: result.queue };
        } catch (requestError) {
          return { appointmentId: appointment._id, error: requestError.message };
        }
      }));
      setQueueSnapshots(Object.fromEntries(queueResults.filter((item) => item.queue).map((item) => [item.appointmentId, item.queue])));
      setQueueErrors(Object.fromEntries(queueResults.filter((item) => item.error).map((item) => [item.appointmentId, item.error])));
      let payments = [];
      let paymentError = "";
      try {
        const paymentResult = await api("/payments/me");
        payments = paymentResult.payments || [];
      } catch (requestError) {
        paymentError = requestError.message;
      }
      const paymentsByAppointment = new Map();
      payments.forEach((payment) => {
        const appointmentId = payment.appointment?.id?.toString();
        if (appointmentId && !paymentsByAppointment.has(appointmentId)) paymentsByAppointment.set(appointmentId, payment);
      });
      setAppointments(currentAppointments.map((appointment) => ({
        ...appointment,
        paymentRecord: paymentsByAppointment.get(appointment._id.toString()) || null,
      })));
      setError(paymentError);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, []);
  useAppointmentUpdates(refresh);

  useEffect(() => {
    let active = true;
    api("/payments/options")
      .then(({ methods }) => { if (active) setOnlinePaymentAvailable(Boolean(methods?.razorpay)); })
      .catch((requestError) => { if (active) setError(requestError.message); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!printDocument) return undefined;
    document.body.classList.add("appointment-print-mode");
    const printTimer = window.setTimeout(() => window.print(), 80);
    const clearPrintDocument = () => setPrintDocument(null);
    window.addEventListener("afterprint", clearPrintDocument);
    return () => {
      window.clearTimeout(printTimer);
      window.removeEventListener("afterprint", clearPrintDocument);
      document.body.classList.remove("appointment-print-mode");
    };
  }, [printDocument]);

  useEffect(() => {
    refresh();
    if (location.state?.booked) setNotice("Your appointment request was sent. We’ll notify you when the doctor responds.");
  }, [refresh, location.state]);

  useEffect(() => {
    if (location.hash !== "#nearby-care") return undefined;
    const frame = window.requestAnimationFrame(() => document.getElementById("nearby-care")?.scrollIntoView({ behavior: "smooth", block: "start" }));
    return () => window.cancelAnimationFrame(frame);
  }, [location.hash]);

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
    if (!onlinePaymentAvailable) {
      setError("Online checkout is not configured. Please contact the hospital about payment.");
      return;
    }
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
            const { payment } = await api("/payments/verify", { method: "POST", body: JSON.stringify({ appointmentId: appointment._id, ...response }) });
            const receiptDetails = [
              payment?.transactionId && `Transaction ID: ${payment.transactionId}`,
              payment?.receiptNumber && `Receipt: ${payment.receiptNumber}`,
            ].filter(Boolean).join(" · ");
            setNotice(`Payment received. Your appointment is paid.${receiptDetails ? ` ${receiptDetails}.` : ""}`);
            await refresh();
          } catch (requestError) {
            setError(requestError.message);
          }
        },
      });
      checkout.on("payment.failed", async (response) => {
        const orderId = response.error?.metadata?.order_id;
        const paymentId = response.error?.metadata?.payment_id;
        if (orderId && paymentId) {
          try {
            await api("/payments/failure", {
              method: "POST",
              body: JSON.stringify({
                appointmentId: appointment._id,
                razorpay_order_id: orderId,
                razorpay_payment_id: paymentId,
                reason: response.error?.code || "Payment declined.",
              }),
            });
            await refresh();
          } catch (requestError) {
            setError(requestError.message);
            return;
          }
        }
        setError(response.error?.description || "Payment could not be completed. You can retry or choose Cash at Hospital.");
      });
      checkout.open();
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  const printConfirmation = (appointment) => {
    setPrintDocument({ kind: "confirmation", appointment });
  };

  const printReceipt = async (paymentId) => {
    setError("");
    try {
      const { receipt } = await api(`/payments/${encodeURIComponent(paymentId)}/receipt`);
      setPrintDocument({ kind: "receipt", receipt });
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
      <div className="page-intro appointment-intro appointment-page-intro">
        <div>
          <span className="eyebrow">YOUR HEALTH, ORGANIZED</span>
          <h1>My appointments</h1>
          <p>Keep track of upcoming visits and your care history.</p>
        </div>
        <Link className="button button-primary book-visit-cta whitespace-nowrap" to="/doctors">
          <span>Book an appointment</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>
      {notice && (
        <div className="success-banner" role="status">
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice("")} aria-label="Dismiss">
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}
      {bookingConfirmation && <section className="booking-confirmation-slip" aria-label="Appointment booking slip">
        <div className="booking-confirmation-heading">
          <div><span className="eyebrow">BOOKING RECEIVED</span><h2>Your appointment slip</h2><p>Keep these details for your visit. Your request is awaiting the doctor's response.</p></div>
          <span className="booking-confirmation-token"><small>QUEUE NUMBER</small><strong>{bookingConfirmation.queueToken ? `#${bookingConfirmation.queueToken}` : "Pending"}</strong></span>
        </div>
        <div className="booking-confirmation-details">
          <span><small>DOCTOR</small><strong>{bookingConfirmation.doctor?.name || "Your clinician"}</strong></span>
          <span><small>HOSPITAL</small><strong>{bookingConfirmation.hospital?.name || bookingConfirmation.doctor?.hospital?.name || "MediBook Health"}</strong></span>
          <span><small>DATE</small><strong>{formatDate(bookingConfirmation.date)}</strong></span>
          <span><small>TIME · HOSPITAL LOCAL</small><strong>{bookingConfirmation.slot}</strong></span>
        </div>
        {bookingConfirmation._id && bookingConfirmation.status === "confirmed" && bookingConfirmation.visitType !== "online" && <div className="appointment-qr-card booking-confirmation-qr">
          <QRCodeSVG value={appointmentQrValue(bookingConfirmation._id)} size={132} title="Appointment check-in QR code" />
          <span><strong>Arrival QR code</strong><small>Show this code at the hospital reception desk.</small></span>
        </div>}
        <p className={`booking-whatsapp-status booking-whatsapp-status-${whatsappDeliveryStatus || "unknown"}`} role={["failed", "not-configured"].includes(whatsappDeliveryStatus) ? "alert" : "status"}>
          {whatsappDeliveryStatus === "sent"
            ? "Your booking slip was sent to your WhatsApp number."
            : whatsappDeliveryStatus === "failed"
              ? "Your appointment is booked, but WhatsApp could not deliver the slip."
              : whatsappDeliveryStatus === "not-configured"
                ? "Your appointment is booked, but automatic WhatsApp delivery is not configured."
                : whatsappDeliveryStatus === "not-requested"
                  ? "Automatic WhatsApp delivery was not requested."
                  : "WhatsApp delivery status is unavailable."}
        </p>
        <div className="booking-confirmation-actions">
          {whatsappDeliveryStatus !== "sent" && <a className="button button-primary button-small" href={whatsappBookingUrl(bookingConfirmation, user?.name)} target="_blank" rel="noreferrer">Share on WhatsApp</a>}
          <button type="button" className="button button-outline button-small" onClick={() => printConfirmation(bookingConfirmation)}>Print / Save slip</button>
          <small>WhatsApp opens with the slip prefilled. Choose a chat and tap Send.</small>
        </div>
      </section>}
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
                <div className="appointment-details">
                  <span><small>DATE & TIME</small><strong>{formatDate(appointment.date)} · {appointment.slot}</strong></span>
                  <span><small>VISIT TYPE</small><strong>{appointment.visitType || "In-person"}</strong></span>
                  <span><small>PAYMENT</small><strong>{appointment.paymentMethod === "cash-at-hospital" ? `Cash at Hospital · ${appointment.paymentStatus || "pending"}` : appointment.paymentStatus === "paid" ? "Razorpay · Paid" : appointment.status === "confirmed" ? `₹${appointment.amount ?? doctor.fees ?? 750} · ${appointment.paymentStatus || "due"}` : "Payment after confirmation"}</strong></span>
                </div>
                {(queueSnapshots[appointment._id] || queueErrors[appointment._id]) && (
                  <section className="patient-live-queue" aria-live="polite" aria-label="Live clinic queue">
                    <div className="patient-live-queue-heading">
                      <div><small>LIVE CLINIC QUEUE</small><strong>{queueSnapshots[appointment._id]?.queueToken ? `Token #${queueSnapshots[appointment._id].queueToken}` : "Token pending"}</strong></div>
                      {queueSnapshots[appointment._id] && <span className={queueSnapshots[appointment._id].isPaused ? "queue-live-paused" : "queue-live-active"}>{queueSnapshots[appointment._id].isPaused ? "Queue paused" : "Live updates"}</span>}
                    </div>
                    {queueErrors[appointment._id]
                      ? <p className="inline-error" role="alert">Live queue unavailable: {queueErrors[appointment._id]}</p>
                      : <div className="patient-live-queue-stats">
                        <span><small>Now serving</small><strong>{queueSnapshots[appointment._id].currentServing?.queueToken ? `#${queueSnapshots[appointment._id].currentServing.queueToken}` : "Not started"}</strong></span>
                        <span><small>Patients ahead</small><strong>{queueSnapshots[appointment._id].patientsAhead}</strong></span>
                        <span><small>Estimated wait</small><strong>{queueWaitLabel(appointment, queueSnapshots[appointment._id])}</strong></span>
                      </div>}
                    <p>Wait times are estimates based on the current queue and average consultation duration.</p>
                  </section>
                )}
                <details className="appointment-booking-details">
                  <summary>Patient and booking details</summary>
                  <div className="appointment-booking-detail-grid">
                    <span><small>Patient</small><strong>{appointment.patientDetails?.fullName || user?.name || "Patient"}</strong></span>
                    <span><small>Phone</small><strong>{appointment.patientDetails?.phone || "Not provided"}</strong></span>
                    <span><small>Email</small><strong>{appointment.patientDetails?.email || user?.email || "Not provided"}</strong></span>
                    <span><small>Address</small><strong>{appointment.patientDetails?.address ? [
                      appointment.patientDetails.address.houseNumber,
                      appointment.patientDetails.address.street,
                      appointment.patientDetails.address.locality,
                      appointment.patientDetails.address.city,
                      appointment.patientDetails.address.state,
                      appointment.patientDetails.address.postalCode,
                      appointment.patientDetails.address.country,
                    ].filter(Boolean).join(", ") : "No address saved"}</strong></span>
                    {appointment.reasonForVisit && <span><small>Reason for visit</small><strong>{appointment.reasonForVisit}</strong></span>}
                    {appointment.patientDetails?.location && <span><small>Shared location</small><strong>{appointment.patientDetails.location.latitude.toFixed(5)}, {appointment.patientDetails.location.longitude.toFixed(5)}</strong></span>}
                  </div>
                </details>
                {["confirmed", "checked-in"].includes(appointment.status) && appointment.visitType !== "online" && <details className="appointment-qr-card">
                  <summary>Show arrival QR code</summary>
                  <div className="appointment-qr-content">
                    <QRCodeSVG value={appointmentQrValue(appointment._id)} size={152} title="Appointment check-in QR code" />
                    <p>Show this code at the hospital reception desk to verify your appointment.</p>
                  </div>
                </details>}
                <div className="appointment-actions">
                  {canManage && <>
                    <button type="button" className="button button-outline button-small" onClick={() => startReschedule(appointment)}><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="16" rx="2.5" /><path d="M7.5 3.5v3M16.5 3.5v3M3.5 9.5h17M8 13h3" /></svg>Reschedule</button>
                    <button type="button" className="subtle-button" onClick={() => cancel(appointment._id)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>Cancel visit</button>
                    {appointment.status === "confirmed" && appointment.paymentMethod !== "cash-at-hospital" && appointment.paymentStatus !== "paid" && !["refunded", "refund-pending"].includes(appointment.paymentStatus) && onlinePaymentAvailable && <button type="button" className="button button-primary button-small" onClick={() => pay(appointment)}><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 10h18m-14 5h3" /></svg>{appointment.paymentStatus === "failed" ? "Retry payment" : "Pay now"}</button>}
                    {appointment.status === "confirmed" && appointment.paymentMethod !== "cash-at-hospital" && appointment.paymentStatus !== "paid" && !onlinePaymentAvailable && <span className="payment-unavailable-note">Online checkout unavailable. Contact the hospital.</span>}
                  </>}
                  {appointment.status === "completed" && !reviewed.includes(appointment._id) && (
                    <button type="button" className="button button-outline button-small" onClick={() => { setFeedbackFor(feedbackFor === appointment._id ? "" : appointment._id); setRating("5"); }}>
                      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9L12 3Z" /></svg>Leave feedback
                    </button>
                  )}
                  {appointment.status === "completed" && reviewed.includes(appointment._id) && <span className="review-thanks">✓ Feedback shared</span>}
                  <button type="button" className="subtle-button" onClick={() => printConfirmation(appointment)}>Print / Save confirmation</button>
                  {appointment.paymentRecord?.status === "paid" && <button type="button" className="subtle-button" onClick={() => printReceipt(appointment.paymentRecord.id)}>Print / Save receipt</button>}
                </div>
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
      ) : (
        <div className="empty-state">
          <span className="empty-icon inline-flex items-center justify-center" aria-hidden="true">
            {appointmentSearch || statusFilter ? (
              <Search className="h-6 w-6" />
            ) : (
              <CalendarCheck2 className="h-6 w-6" />
            )}
          </span>
          <strong>
            {appointmentSearch || statusFilter
              ? "No visits match these filters"
              : appointmentView === "upcoming"
                ? "No upcoming visits"
                : appointmentView === "history"
                  ? "No visit history yet"
                  : "No appointments yet"}
          </strong>
          <p>
            {appointmentSearch || statusFilter
              ? "Try a different search or clear the status filter."
              : appointmentView === "upcoming"
                ? "When you request an appointment, it will appear here with its status and next steps."
                : appointmentView === "history"
                  ? "Completed, cancelled, and declined appointments will appear here."
                  : "Your booked visits will appear here. Search across all statuses whenever you need to find one."}
          </p>
          {appointmentSearch || statusFilter ? (
            <button
              type="button"
              className="text-link inline-flex items-center gap-1.5"
              onClick={() => { setAppointmentSearch(""); setStatusFilter(""); setAppointmentView("all"); }}
            >
              <span>Clear filters</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : (
            appointmentView !== "history" && (
              <Link className="button button-primary" to="/doctors">
                <span>Book an appointment</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            )
          )}
        </div>
      )}
      <section className="care-tools-section" id="nearby-care">
        <div className="care-tools-heading"><span className="eyebrow">MORE SUPPORT</span><h2>Explore care near you</h2><p>Find nearby hospitals, see doctor matches, or get emergency guidance.</p></div>
        <PatientCareHub />
      </section>
      {printDocument && createPortal(<section className="appointment-print-sheet" aria-label="Appointment document">
        {printDocument.kind === "confirmation" ? <>
          <div className="appointment-print-brand">MediBook Care</div>
          <h1>Appointment confirmation</h1>
          <p>Appointment ID: <strong>{printDocument.appointment._id}</strong></p>
          <p>Patient: <strong>{printDocument.appointment.patientDetails?.fullName || user?.name || "Patient"}</strong></p>
          <p>Doctor: <strong>{printDocument.appointment.doctor?.name || "Your clinician"}</strong>{printDocument.appointment.doctor?.speciality ? ` · ${printDocument.appointment.doctor.speciality}` : ""}</p>
          <p>Hospital: <strong>{printDocument.appointment.hospital?.name || printDocument.appointment.doctor?.hospital?.name || "MediBook Health"}</strong></p>
          <p>Date & time: <strong>{formatDate(printDocument.appointment.date)} · {printDocument.appointment.slot}</strong></p>
          <p>Queue number: <strong>{printDocument.appointment.queueToken ? `#${printDocument.appointment.queueToken}` : "Pending"}</strong></p>
          <p>Status: <strong>{formatStatus(printDocument.appointment.status)}</strong></p>
          <p>Payment method: <strong>{printDocument.appointment.paymentMethod === "cash-at-hospital" ? "Cash at Hospital" : "Razorpay"}</strong></p>
          <p>Payment status: <strong>{printDocument.appointment.paymentStatus || "unpaid"}</strong></p>
          {printDocument.appointment.status === "confirmed" && printDocument.appointment.visitType !== "online" && <div className="appointment-print-qr">
            <QRCodeSVG value={appointmentQrValue(printDocument.appointment._id)} size={150} title="Appointment check-in QR code" />
            <p>Show this QR code at the hospital reception desk.</p>
          </div>}
        </> : <>
          <div className="appointment-print-brand">MediBook Care</div>
          <h1>Payment receipt</h1>
          <p>Receipt number: <strong>{printDocument.receipt.number || "—"}</strong></p>
          <p>Patient: <strong>{user?.name || "Patient"}</strong></p>
          <p>Doctor: <strong>{printDocument.receipt.appointment?.doctor || "—"}</strong>{printDocument.receipt.appointment?.speciality ? ` · ${printDocument.receipt.appointment.speciality}` : ""}</p>
          <p>Hospital: <strong>{printDocument.receipt.appointment?.hospital || "—"}</strong></p>
          <p>Appointment: <strong>{printDocument.receipt.appointment?.date ? `${formatDate(printDocument.receipt.appointment.date)} · ${printDocument.receipt.appointment.slot || ""}` : "—"}</strong></p>
          <p>Paid on: <strong>{printDocument.receipt.paidAt ? new Date(printDocument.receipt.paidAt).toLocaleString() : "—"}</strong></p>
          <p>Payment method: <strong>{printDocument.receipt.method === "cash-at-hospital" ? "Cash at Hospital" : "Razorpay"}</strong></p>
          {printDocument.receipt.transactionId && <p>Transaction ID: <strong>{printDocument.receipt.transactionId}</strong></p>}
          <div className="appointment-print-total"><span>Total received</span><strong>₹{Number(printDocument.receipt.amount).toLocaleString("en-IN")} {printDocument.receipt.currency}</strong></div>
        </>}
        <small>Save this document from the browser print dialog as a PDF.</small>
      </section>, document.body)}
    </div>
  );
}

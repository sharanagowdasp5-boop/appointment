import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import DoctorImage from "../Components/DoctorImage";
import { useApp } from "../contexts/AppContext";
import { api, formatDate, hospitalDate } from "../api/client";
import { formatPrescriptionContent } from "../services/medicalRecords";
import useAppointmentUpdates from "../hooks/useAppointmentUpdates";
import NotificationBell from "../Components/NotificationBell";
import ThemeToggleButton from "../Components/ThemeToggleButton";
import DoctorPatientChartModal from "../Components/DoctorPatientChartModal";
import CallNursePanel from "../Components/CallNursePanel";

const appointmentStatuses = ["all", "pending", "confirmed", "checked-in", "in-consultation", "completed", "cancelled", "rejected", "no-show"];
const slotOptions = ["09:00", "10:00", "11:00", "12:00", "13:00", "14:00", "15:00", "16:00", "17:00"];
const emptyDraft = {
  appointmentId: "",
  recordType: "note",
  title: "",
  content: "",
  diagnosis: "",
  medicines: [{ name: "", dosage: "", frequency: "", duration: "" }],
  instructions: "",
};

function dayKey(value) {
  return new Date(value).toISOString().slice(0, 10);
}

function addCalendarDays(value, days) {
  const date = new Date(`${value}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function getCalendarDates(value, mode) {
  if (mode === "daily") return [value];
  if (mode === "weekly") {
    const weekday = new Date(`${value}T00:00:00.000Z`).getUTCDay();
    const start = addCalendarDays(value, -weekday);
    return Array.from({ length: 7 }, (_, index) => addCalendarDays(start, index));
  }
  const monthStart = new Date(`${value.slice(0, 7)}-01T00:00:00.000Z`);
  const firstDay = monthStart.getUTCDay();
  const start = addCalendarDays(monthStart.toISOString().slice(0, 10), -firstDay);
  return Array.from({ length: 42 }, (_, index) => addCalendarDays(start, index));
}

function shiftCalendar(value, mode, amount) {
  if (mode !== "monthly") return addCalendarDays(value, mode === "weekly" ? amount * 7 : amount);
  const date = new Date(`${value.slice(0, 7)}-01T00:00:00.000Z`);
  date.setUTCMonth(date.getUTCMonth() + amount);
  return date.toISOString().slice(0, 10);
}

function appointmentStarted(date, slot, timeZone, today) {
  const appointmentDate = dayKey(date);
  if (appointmentDate < today) return true;
  if (appointmentDate > today) return false;
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date());
  const hour = parts.find((item) => item.type === "hour")?.value || "00";
  const minute = parts.find((item) => item.type === "minute")?.value || "00";
  return slot <= `${hour}:${minute}`;
}

function currency(value) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(value || 0);
}

function DoctorIcon({ name }) {
  const paths = {
    calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M7 3v4M17 3v4M3 10h18M8 14h2M14 14h2M8 18h2M14 18h2" /></>,
    patient: <><path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="10" cy="7" r="4" /><path d="M20 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8" /></>,
    clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
    check: <><path d="m5 12 4 4L19 6" /></>,
    money: <><circle cx="12" cy="12" r="9" /><path d="M16 8.5c-.7-.8-1.8-1.3-3.2-1.3-1.7 0-2.8.8-2.8 2s1.1 1.7 3 2.1 3 1 3 2.4-1.2 2.3-3 2.3c-1.5 0-2.7-.5-3.5-1.5M12 5.5v13" /></>,
    star: <><path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9L12 3Z" /></>,
    records: <><path d="M5 3h10l4 4v14H5z" /><path d="M14 3v5h5M8 12h8M8 16h8" /></>,
    hospital: <><path d="M3 21h18M5 21V5l7-3v19M12 8h7v13M8 7h1M8 11h1M8 15h1M15 12h1M15 16h1" /></>,
    chart: <><path d="M3 3v18h18M8 15l4-4 3 3 6-7" /></>,
    dashboard: <><rect x="3" y="3" width="8" height="8" rx="1.5" /><rect x="13" y="3" width="8" height="5" rx="1.5" /><rect x="13" y="10" width="8" height="11" rx="1.5" /><rect x="3" y="13" width="8" height="8" rx="1.5" /></>,
  };
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}

function MetricCard({ label, value, note, icon, tone = "" }) {
  return (
    <article className={`doctor-metric-card ${tone}`}>
      <span className="doctor-metric-icon"><DoctorIcon name={icon} /></span>
      <small>{label}</small>
      <strong>{value}</strong>
      {note && <span className="doctor-metric-note">{note}</span>}
    </article>
  );
}

function StatusBadge({ status }) {
  return <span className={`doctor-status doctor-status-${status}`}>{status.replaceAll("-", " ")}</span>;
}

function QueuePriorityControl({ item, saving, onSave }) {
  const [priority, setPriority] = useState(item.priority || "normal");
  const [reason, setReason] = useState("");

  useEffect(() => setPriority(item.priority || "normal"), [item.priority]);

  return (
    <form className="doctor-queue-triage" onSubmit={(event) => {
      event.preventDefault();
      void onSave(item.appointmentId, priority, reason).then((saved) => {
        if (saved) setReason("");
      });
    }}>
      <label>
        <span className="sr-only">Clinical queue priority</span>
        <select value={priority} onChange={(event) => setPriority(event.target.value)} disabled={saving}>
          <option value="normal">Normal</option>
          <option value="urgent">Urgent</option>
          <option value="emergency">Emergency</option>
        </select>
      </label>
      <label>
        <span className="sr-only">Clinical triage reason</span>
        <input value={reason} onChange={(event) => setReason(event.target.value)} minLength={2} maxLength={500} required disabled={saving} placeholder="Clinical reason" />
      </label>
      <button type="submit" className="button button-outline button-small" disabled={saving || priority === item.priority}>{saving ? "Saving…" : "Set priority"}</button>
    </form>
  );
}

function DoctorDashboard() {
  const { user } = useApp();
  const location = useLocation();
  const [doctor, setDoctor] = useState(null);
  const [dashboard, setDashboard] = useState(null);
  const [appointments, setAppointments] = useState([]);
  const [todayAppointmentRows, setTodayAppointmentRows] = useState([]);
  const [queueSnapshot, setQueueSnapshot] = useState(null);
  const [queueError, setQueueError] = useState("");
  const [queueAction, setQueueAction] = useState("");
  const [averageConsultationInput, setAverageConsultationInput] = useState("15");
  const [appointmentPage, setAppointmentPage] = useState({ page: 1, pageSize: 20, total: 0, totalPages: 0 });
  const [appointmentsLoading, setAppointmentsLoading] = useState(false);
  const [records, setRecords] = useState([]);
  const [reviews, setReviews] = useState([]);
  const [reviewCount, setReviewCount] = useState(0);
  const [availability, setAvailability] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [appointmentError, setAppointmentError] = useState("");
  const [todayAppointmentError, setTodayAppointmentError] = useState("");
  const [dashboardError, setDashboardError] = useState("");
  const [recordsError, setRecordsError] = useState("");
  const [reviewsError, setReviewsError] = useState("");
  const [availabilityError, setAvailabilityError] = useState("");
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [dateFilter, setDateFilter] = useState("");
  const [appointmentView, setAppointmentView] = useState("list");
  const [trendPeriod, setTrendPeriod] = useState("week");
  const [appointmentSearchInput, setAppointmentSearchInput] = useState("");
  const [appointmentSearch, setAppointmentSearch] = useState("");
  const [calendarMode, setCalendarMode] = useState("weekly");
  const [calendarDate, setCalendarDate] = useState(hospitalDate());
  const [patientSearch, setPatientSearch] = useState("");
  const [patientFilter, setPatientFilter] = useState("");
  const [availabilityDate, setAvailabilityDate] = useState("");
  const [availabilitySlots, setAvailabilitySlots] = useState([]);
  const [availabilityLoading, setAvailabilityLoading] = useState(false);
  const [savingAvailability, setSavingAvailability] = useState(false);
  const [availabilityReload, setAvailabilityReload] = useState(0);
  const [savingAppointment, setSavingAppointment] = useState("");
  const [rescheduleAppointmentId, setRescheduleAppointmentId] = useState("");
  const [rescheduleDate, setRescheduleDate] = useState("");
  const [rescheduleSlot, setRescheduleSlot] = useState("");
  const [cancelAppointmentId, setCancelAppointmentId] = useState("");
  const [cancelReason, setCancelReason] = useState("");
  const [rejectAppointmentId, setRejectAppointmentId] = useState("");
  const [rejectReason, setRejectReason] = useState("");
  const [followUpAppointmentId, setFollowUpAppointmentId] = useState("");
  const [followUpDate, setFollowUpDate] = useState("");
  const [followUpSlot, setFollowUpSlot] = useState("");
  const [alternativeSlots, setAlternativeSlots] = useState([]);
  const [detailsAppointmentId, setDetailsAppointmentId] = useState("");
  const [appointmentDetails, setAppointmentDetails] = useState(null);
  const [patientRecords, setPatientRecords] = useState([]);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [detailsError, setDetailsError] = useState("");
  const [medicalFileDraft, setMedicalFileDraft] = useState({ file: null, title: "", category: "lab-result", description: "", recordDate: new Date().toISOString().slice(0, 10) });
  const [uploadingMedicalFile, setUploadingMedicalFile] = useState(false);
  const [privateFilePreview, setPrivateFilePreview] = useState(null);
  const [availabilityBlockReason, setAvailabilityBlockReason] = useState("");
  const [recordDraft, setRecordDraft] = useState(emptyDraft);
  const [savingRecord, setSavingRecord] = useState(false);
  const [printRecord, setPrintRecord] = useState(null);
  const [chartPatient, setChartPatient] = useState(null);
  const [callNursePrefill, setCallNursePrefill] = useState(null);
  const [assignedPatients, setAssignedPatients] = useState([]);
  const [nurseRequests, setNurseRequests] = useState([]);

  const loadCoordinationData = useCallback(async () => {
    try {
      const [patientsRes, nurseReqRes] = await Promise.allSettled([
        api("/coordination/doctor/patients"),
        api("/coordination/nurse-requests"),
      ]);
      if (patientsRes.status === "fulfilled") setAssignedPatients(patientsRes.value.patients || []);
      if (nurseReqRes.status === "fulfilled") setNurseRequests(nurseReqRes.value.requests || []);
    } catch {
      // Non-fatal
    }
  }, []);

  const loadWorkspace = useCallback(async (background = false) => {
    if (background) setRefreshing(true);
    else setLoading(true);
    setActionError("");
    try {
      const { doctor: profile } = await api("/doctors/me");
      setDoctor(profile);
      setAverageConsultationInput(String(profile.averageConsultationMinutes || 15));
      if (profile.approvalStatus && profile.approvalStatus !== "approved") {
        setDashboard(null);
        setAppointments([]);
        setTodayAppointmentRows([]);
        setQueueSnapshot(null);
        setRecords([]);
        setReviews([]);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const currentDay = hospitalDate(0, profile.hospital?.timeZone || "Asia/Kolkata");
      const [dashboardResult, todayResult, queueResult, recordsResult, reviewsResult] = await Promise.allSettled([
        api(`/doctors/me/dashboard?period=${trendPeriod}`),
        api(`/appointments/me?from=${currentDay}&to=${currentDay}&pageSize=100`),
        api("/appointments/queue/today"),
        api("/medical-records"),
        api("/doctors/me/reviews"),
      ]);
      if (dashboardResult.status === "fulfilled") {
        setDashboard(dashboardResult.value);
        setDashboardError("");
      } else setDashboardError(dashboardResult.reason.message);
      if (todayResult.status === "fulfilled") {
        setTodayAppointmentRows(todayResult.value.appointments || []);
        setTodayAppointmentError("");
      } else setTodayAppointmentError(todayResult.reason.message);
      if (queueResult.status === "fulfilled") {
        setQueueSnapshot(queueResult.value.queue);
        setQueueError("");
      } else {
        setQueueSnapshot(null);
        setQueueError(queueResult.reason.message);
      }
      if (recordsResult.status === "fulfilled") {
        setRecords(recordsResult.value.records || []);
        setRecordsError("");
      } else setRecordsError(recordsResult.reason.message);
      if (reviewsResult.status === "fulfilled") {
        setReviews(reviewsResult.value.reviews || []);
        setReviewCount(reviewsResult.value.total || 0);
        setReviewsError("");
      } else setReviewsError(reviewsResult.reason.message);
    } catch (requestError) {
      setActionError(requestError.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [trendPeriod]);

  const loadAppointments = useCallback(async () => {
    if (!doctor?._id || (doctor.approvalStatus && doctor.approvalStatus !== "approved")) return;
    setAppointmentsLoading(true);
    try {
      const pageSize = appointmentView === "calendar" ? 100 : 20;
      const query = new URLSearchParams({ page: String(appointmentPage.page), pageSize: String(pageSize) });
      if (statusFilter !== "all") query.set("status", statusFilter);
      if (appointmentView === "calendar") {
        const calendarDates = getCalendarDates(calendarDate, calendarMode);
        query.set("from", calendarDates[0]);
        query.set("to", calendarDates[calendarDates.length - 1]);
      } else if (dateFilter) {
        query.set("from", dateFilter);
        query.set("to", dateFilter);
      }
      if (appointmentSearch) query.set("search", appointmentSearch);
      if (patientFilter) query.set("patientId", patientFilter);
      const result = await api(`/appointments/me?${query.toString()}`);
      setAppointments(result.appointments || []);
      setAppointmentPage((current) => ({ ...current, page: result.page, pageSize: result.pageSize, total: result.total, totalPages: result.totalPages }));
      setAppointmentError("");
    } catch (requestError) {
      setAppointmentError(requestError.message);
    } finally {
      setAppointmentsLoading(false);
    }
  }, [appointmentPage.page, appointmentSearch, appointmentView, calendarDate, calendarMode, dateFilter, doctor?._id, doctor?.approvalStatus, patientFilter, statusFilter]);

  useEffect(() => { loadWorkspace(); }, [loadWorkspace]);
  useEffect(() => {
    if (doctor?._id && (!doctor.approvalStatus || doctor.approvalStatus === "approved")) {
      void loadAppointments();
      void loadCoordinationData();
    }
  }, [doctor?._id, doctor?.approvalStatus, loadAppointments, loadCoordinationData]);
  const refreshRealtime = useCallback(async () => {
    if (!doctor?._id) return;
    await Promise.all([loadWorkspace(true), loadAppointments(), loadCoordinationData()]);
  }, [doctor?._id, loadAppointments, loadCoordinationData, loadWorkspace]);
  const refreshAvailabilityRealtime = useCallback((update) => {
    if (update && update.doctorId !== doctor?._id) return;
    setAvailabilityReload((current) => current + 1);
  }, [doctor?._id]);
  const connection = useAppointmentUpdates(refreshRealtime, refreshAvailabilityRealtime, {
    "nurse:request:created": () => { void loadCoordinationData(); },
    "nurse:request:updated": (payload) => {
      if (payload?.request) {
        setNotice(`Nurse update: ${payload.request.requestType} for ${payload.request.patientCode} is now ${payload.request.status}.`);
      }
      void loadCoordinationData();
    },
    "nurse:request:escalated": (payload) => {
      if (payload?.request) {
        setNotice(`Escalation notice: ${payload.request.requestType} (${payload.request.patientCode}, Room ${payload.request.roomNumber}) escalated.`);
      }
      void loadCoordinationData();
    },
    "appointment:assigned": () => {
      void refreshRealtime();
    },
  });
  useEffect(() => {
    if (loading || location.pathname !== "/dashboard" || !location.hash) return undefined;
    const frame = window.requestAnimationFrame(() => {
      (document.getElementById(location.hash.slice(1)) || document.getElementById("doctor-overview"))?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [loading, location.hash, location.pathname]);
  useEffect(() => {
    if (!printRecord) return undefined;
    const finishPrint = () => setPrintRecord(null);
    document.body.classList.add("doctor-prescription-print");
    window.addEventListener("afterprint", finishPrint, { once: true });
    const timer = window.setTimeout(() => window.print(), 100);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("afterprint", finishPrint);
      document.body.classList.remove("doctor-prescription-print");
    };
  }, [printRecord]);

  const timeZone = doctor?.hospital?.timeZone || "Asia/Kolkata";
  useEffect(() => {
    if (!doctor?._id || (doctor.approvalStatus && doctor.approvalStatus !== "approved")) return undefined;
    let active = true;
    const from = hospitalDate(0, timeZone);
    const to = hospitalDate(30, timeZone);
    setAvailabilityLoading(true);
    setAvailabilityError("");
    setAvailability([]);
    api(`/doctors/${doctor._id}/availability?from=${from}&to=${to}`)
      .then(({ availability: days }) => {
        if (!active) return;
        setAvailability(days || []);
        setAvailabilityDate((current) => current || hospitalDate(1, timeZone));
      })
      .catch((requestError) => { if (active) setAvailabilityError(requestError.message); })
      .finally(() => { if (active) setAvailabilityLoading(false); });
    return () => { active = false; };
  }, [availabilityReload, doctor?._id, doctor?.approvalStatus, timeZone]);

  const selectedAvailability = availability.find((day) => dayKey(day.date) === availabilityDate);
  useEffect(() => {
    if (selectedAvailability) setAvailabilitySlots(selectedAvailability.slots.map((slot) => slot.startAt));
    else setAvailabilitySlots([]);
  }, [availabilityDate, availability]);

  const metrics = dashboard?.metrics || {};
  const today = hospitalDate(0, timeZone);
  const todayAppointments = todayAppointmentRows.filter((item) => ["pending", "confirmed", "checked-in", "in-consultation"].includes(item.status));
  const queueAppointments = queueSnapshot?.appointments || [];
  const queueWaitingCount = queueSnapshot?.waitingCount || 0;
  const queueConsultingCount = queueSnapshot?.currentServing ? 1 : 0;
  const canCallNext = Boolean(queueSnapshot?.nextCallableAppointmentId);
  const filteredAppointments = useMemo(() => [...appointments]
    .sort((first, second) => {
      const firstActive = ["pending", "confirmed"].includes(first.status);
      const secondActive = ["pending", "confirmed"].includes(second.status);
      if (firstActive !== secondActive) return firstActive ? -1 : 1;
      const firstDate = new Date(first.date).getTime();
      const secondDate = new Date(second.date).getTime();
      return firstActive
        ? firstDate - secondDate || first.slot.localeCompare(second.slot)
        : secondDate - firstDate;
    }), [appointments]);
  const patients = useMemo(() => {
    const entries = new Map();
    appointments.forEach((item) => {
      const patient = item.patient;
      if (!patient?._id) return;
      const key = patient._id;
      const entry = entries.get(key) || { patient, visits: 0, lastVisit: item.date };
      entry.visits += 1;
      if (new Date(item.date) > new Date(entry.lastVisit)) entry.lastVisit = item.date;
      entries.set(key, entry);
    });
    return [...entries.values()]
      .filter(({ patient }) => `${patient.user?.name || ""} ${patient.phone || patient.user?.phone || ""}`.toLowerCase().includes(patientSearch.trim().toLowerCase()))
      .sort((first, second) => new Date(second.lastVisit) - new Date(first.lastVisit));
  }, [appointments, patientSearch]);
  const patientNames = useMemo(() => new Map(appointments.map((item) => [item.patient?._id, item.patient?.user?.name || "Patient"])), [appointments]);
  const trendDays = trendPeriod === "month" ? 30 : 7;
  const trend = useMemo(() => Array.from({ length: trendDays }, (_, index) => {
    const date = hospitalDate(index - (trendDays - 1), timeZone);
    return { date, count: dashboard?.daily?.find((item) => item._id === date)?.appointments || 0 };
  }), [dashboard, timeZone, trendDays]);
  const trendMaximum = Math.max(1, ...trend.map((item) => item.count));
  const calendarDates = getCalendarDates(calendarDate, calendarMode);
  const availableTimeOptions = [...new Set([...slotOptions, ...(selectedAvailability?.slots || []).map((slot) => slot.startAt)])].sort();
  const hasBookedAvailability = Boolean(selectedAvailability?.slots.some((slot) => slot.isBooked));
  const paidAppointments = appointments.filter((item) => item.paymentStatus === "paid").slice(0, 8);

  const updateAvailabilityDate = (date) => {
    setAvailabilityDate(date);
    const day = availability.find((item) => dayKey(item.date) === date);
    setAvailabilitySlots(day?.slots.map((slot) => slot.startAt) || []);
  };

  const saveAvailability = async (event) => {
    event.preventDefault();
    if (!availabilityDate || !availabilitySlots.length || hasBookedAvailability) return;
    setAvailabilityError("");
    setSavingAvailability(true);
    try {
      const { availability: saved } = await api(`/doctors/${doctor._id}/availability`, {
        method: "POST",
        body: JSON.stringify({ date: availabilityDate, slots: availabilitySlots }),
      });
      setAvailability((current) => [
        ...current.filter((item) => dayKey(item.date) !== availabilityDate),
        saved,
      ].sort((first, second) => new Date(first.date) - new Date(second.date)));
      setNotice("Availability saved for this date.");
    } catch (requestError) {
      setAvailabilityError(requestError.message);
    } finally {
      setSavingAvailability(false);
    }
  };

  const updateAppointment = async (appointmentId, action, reason) => {
    setActionError("");
    setNotice("");
    setSavingAppointment(appointmentId);
    try {
      await api(`/appointments/${appointmentId}/${action === "complete" ? "complete" : "status"}`, {
        method: "PATCH",
        ...(action === "complete" ? {} : { body: JSON.stringify({ status: action, ...(reason ? { reason } : {}) }) }),
      });
      const actionNotices = {
        confirmed: "Appointment accepted.",
        rejected: "Appointment request declined.",
        "checked-in": "Patient checked in.",
        "in-consultation": "Consultation started.",
        "no-show": "No-show recorded and the slot released.",
        complete: "Consultation marked complete.",
      };
      setNotice(actionNotices[action] || "Appointment status updated.");
      await Promise.all([loadWorkspace(true), loadAppointments()]);
    } catch (requestError) {
      setActionError(requestError.message);
    } finally {
      setSavingAppointment("");
    }
  };

  const setQueuePaused = async (isPaused) => {
    setQueueAction(isPaused ? "pausing" : "resuming");
    setActionError("");
    try {
      const result = await api("/appointments/queue/today", {
        method: "PATCH",
        body: JSON.stringify({ isPaused }),
      });
      setQueueSnapshot(result.queue);
      setNotice(isPaused ? "Today's clinic queue is paused." : "Today's clinic queue has resumed.");
    } catch (requestError) {
      setActionError(requestError.message);
    } finally {
      setQueueAction("");
    }
  };

  const callNextPatient = async () => {
    setQueueAction("calling-next");
    setActionError("");
    try {
      const result = await api("/appointments/queue/today/call-next", { method: "POST" });
      setQueueSnapshot(result.queue);
      setNotice(`Token #${result.appointment?.queueToken || "—"} called for consultation.`);
      await Promise.all([loadWorkspace(true), loadAppointments()]);
    } catch (requestError) {
      setActionError(requestError.message);
    } finally {
      setQueueAction("");
    }
  };

  const saveAverageConsultation = async (event) => {
    event.preventDefault();
    const minutes = Number(averageConsultationInput);
    if (!Number.isInteger(minutes) || minutes < 5 || minutes > 120) {
      setActionError("Average consultation duration must be between 5 and 120 minutes.");
      return;
    }
    setQueueAction("saving-duration");
    setActionError("");
    try {
      const result = await api("/doctors/me", {
        method: "PATCH",
        body: JSON.stringify({ averageConsultationMinutes: minutes }),
      });
      setDoctor(result.doctor);
      setNotice("Average consultation duration updated.");
      await loadWorkspace(true);
    } catch (requestError) {
      setActionError(requestError.message);
    } finally {
      setQueueAction("");
    }
  };

  const updateQueuePriority = async (appointmentId, priority, reason) => {
    setQueueAction(`priority:${appointmentId}`);
    setActionError("");
    try {
      await api(`/appointments/${appointmentId}/priority`, {
        method: "PATCH",
        body: JSON.stringify({ priority, reason }),
      });
      setNotice("Clinical queue priority updated and recorded.");
      await Promise.all([loadWorkspace(true), loadAppointments()]);
      return true;
    } catch (requestError) {
      setActionError(requestError.message);
      return false;
    } finally {
      setQueueAction("");
    }
  };

  const rescheduleAppointment = async (event) => {
    event.preventDefault();
    if (!rescheduleAppointmentId || !rescheduleDate || !rescheduleSlot) return;
    setActionError("");
    setSavingAppointment(rescheduleAppointmentId);
    try {
      await api(`/appointments/${rescheduleAppointmentId}/reschedule`, {
        method: "PATCH",
        body: JSON.stringify({ date: rescheduleDate, slot: rescheduleSlot }),
      });
      setNotice("Appointment rescheduled and both time slots updated.");
      setRescheduleAppointmentId("");
      setRescheduleDate("");
      setRescheduleSlot("");
      setAlternativeSlots([]);
      setAvailabilityReload((current) => current + 1);
      await Promise.all([loadWorkspace(true), loadAppointments()]);
    } catch (requestError) {
      setActionError(requestError.message);
      if (requestError.details?.alternatives) setAlternativeSlots(requestError.details.alternatives);
    } finally {
      setSavingAppointment("");
    }
  };

  const cancelAppointment = async (event) => {
    event.preventDefault();
    if (!cancelAppointmentId || !cancelReason.trim()) return;
    setActionError("");
    setSavingAppointment(cancelAppointmentId);
    try {
      await api(`/appointments/${cancelAppointmentId}/cancel`, {
        method: "PATCH",
        body: JSON.stringify({ reason: cancelReason.trim() }),
      });
      setNotice("Appointment cancelled and its time slot released.");
      setCancelAppointmentId("");
      setCancelReason("");
      setAlternativeSlots([]);
      setAvailabilityReload((current) => current + 1);
      await Promise.all([loadWorkspace(true), loadAppointments()]);
    } catch (requestError) {
      setActionError(requestError.message);
      if (requestError.details?.alternatives) setAlternativeSlots(requestError.details.alternatives);
    } finally {
      setSavingAppointment("");
    }
  };

  const rejectAppointment = async (event) => {
    event.preventDefault();
    if (!rejectAppointmentId || !rejectReason.trim()) return;
    await updateAppointment(rejectAppointmentId, "rejected", rejectReason.trim());
    setRejectAppointmentId("");
    setRejectReason("");
  };

  const openAppointmentDetails = async (appointmentId) => {
    if (detailsAppointmentId === appointmentId) {
      setDetailsAppointmentId("");
      setAppointmentDetails(null);
      setPatientRecords([]);
      return;
    }
    setDetailsAppointmentId(appointmentId);
    setAppointmentDetails(null);
    setPatientRecords([]);
    setDetailsError("");
    setDetailsLoading(true);
    try {
      const appointment = appointments.find((item) => item._id === appointmentId);
      const patientId = appointment?.patient?._id || appointment?.patient;
      const [details, recordResult] = await Promise.all([
        api(`/appointments/${appointmentId}/details`),
        patientId ? api(`/medical-records?patientId=${encodeURIComponent(patientId)}`) : Promise.resolve({ records: [] }),
      ]);
      setAppointmentDetails(details);
      setPatientRecords(recordResult.records || []);
    } catch (requestError) {
      setDetailsError(requestError.message);
    } finally {
      setDetailsLoading(false);
    }
  };

  const uploadPatientFile = async (appointmentId, event) => {
    event.preventDefault();
    const appointment = appointments.find((item) => item._id === appointmentId);
    const patientId = appointment?.patient?._id || appointment?.patient;
    if (!medicalFileDraft.file || !patientId) {
      setDetailsError("Choose a patient file before uploading.");
      return;
    }
    if (!["application/pdf", "image/jpeg", "image/png"].includes(medicalFileDraft.file.type)) {
      setDetailsError("Choose a PDF, JPEG, or PNG medical file.");
      return;
    }
    if (medicalFileDraft.file.size > 5 * 1024 * 1024) {
      setDetailsError("Medical files must be 5 MB or smaller.");
      return;
    }
    setUploadingMedicalFile(true);
    setDetailsError("");
    try {
      const formData = new FormData();
      formData.append("file", medicalFileDraft.file);
      formData.append("appointmentId", appointmentId);
      formData.append("title", medicalFileDraft.title || medicalFileDraft.file.name);
      formData.append("category", medicalFileDraft.category);
      formData.append("description", medicalFileDraft.description);
      formData.append("recordDate", medicalFileDraft.recordDate);
      let uploaded;
      try {
        uploaded = await api("/medical-records/upload", { method: "POST", body: formData });
      } catch (requestError) {
        setDetailsError(requestError.message);
        return;
      }
      setMedicalFileDraft({ file: null, title: "", category: "lab-result", description: "", recordDate: new Date().toISOString().slice(0, 10) });
      const input = document.getElementById("doctor-medical-file-input");
      if (input) input.value = "";
      setNotice(`${uploaded.record.title} was added to the patient's secure record.`);
      try {
        const { records: updatedRecords } = await api(`/medical-records?patientId=${encodeURIComponent(patientId)}`);
        setPatientRecords(updatedRecords || []);
      } catch (requestError) {
        setDetailsError(`The file was saved, but the records list could not be refreshed: ${requestError.message}`);
      }
    } finally {
      setUploadingMedicalFile(false);
    }
  };

  const accessPrivateFile = async (record, mode) => {
    setDetailsError("");
    try {
      const patientId = record.patient?._id || record.patient;
      const result = await api(`/medical-records/${record.id}/${mode}?patientId=${encodeURIComponent(patientId)}`);
      if (mode === "preview") setPrivateFilePreview({ title: record.title, url: result.previewUrl });
      else window.location.assign(result.downloadUrl);
    } catch (requestError) {
      setDetailsError(requestError.message);
    }
  };

  const scheduleFollowUp = async (event) => {
    event.preventDefault();
    if (!followUpAppointmentId || !followUpDate || !followUpSlot) return;
    setActionError("");
    setSavingAppointment(followUpAppointmentId);
    try {
      await api(`/appointments/${followUpAppointmentId}/follow-up`, {
        method: "POST",
        body: JSON.stringify({ date: followUpDate, slot: followUpSlot, reasonForVisit: "Follow-up visit" }),
      });
      setNotice("Follow-up request sent to the patient for confirmation.");
      setFollowUpAppointmentId("");
      setFollowUpDate("");
      setFollowUpSlot("");
      setAvailabilityReload((current) => current + 1);
      await Promise.all([loadWorkspace(true), loadAppointments()]);
    } catch (requestError) {
      setActionError(requestError.message);
      if (requestError.details?.alternatives) setAlternativeSlots(requestError.details.alternatives);
    } finally {
      setSavingAppointment("");
    }
  };

  const blockAvailabilityDate = async () => {
    if (!availabilityDate || hasBookedAvailability) return;
    setAvailabilityError("");
    setSavingAvailability(true);
    try {
      const { availability: blocked } = await api(`/doctors/${doctor._id}/availability`, {
        method: "POST",
        body: JSON.stringify({ date: availabilityDate, isBlocked: true, blockReason: availabilityBlockReason.trim() || undefined }),
      });
      setAvailability((current) => [...current.filter((item) => dayKey(item.date) !== availabilityDate), blocked].sort((first, second) => new Date(first.date) - new Date(second.date)));
      setAvailabilityBlockReason("");
      setNotice("The selected date is blocked and cannot be booked.");
    } catch (requestError) {
      setAvailabilityError(requestError.message);
    } finally {
      setSavingAvailability(false);
    }
  };

  const restoreAvailabilityDate = async () => {
    if (!availabilityDate) return;
    setAvailabilityError("");
    setSavingAvailability(true);
    try {
      const { availability: restored } = await api(`/doctors/${doctor._id}/availability`, {
        method: "POST",
        body: JSON.stringify({ date: availabilityDate, slots: slotOptions.slice(0, 6) }),
      });
      setAvailability((current) => [...current.filter((item) => dayKey(item.date) !== availabilityDate), restored].sort((first, second) => new Date(first.date) - new Date(second.date)));
      setNotice("Availability restored for the selected date.");
    } catch (requestError) {
      setAvailabilityError(requestError.message);
    } finally {
      setSavingAvailability(false);
    }
  };

  const openRecordForm = (appointmentId, recordType) => {
    setRecordDraft({ ...emptyDraft, appointmentId, recordType, title: recordType === "prescription" ? "Prescription" : "" });
    setActionError("");
  };

  const saveRecord = async (event) => {
    event.preventDefault();
    setActionError("");
    const content = recordDraft.recordType === "prescription"
      ? JSON.stringify({
        formatVersion: "medibook-prescription-v1",
        diagnosis: recordDraft.diagnosis,
        medicines: recordDraft.medicines,
        instructions: recordDraft.instructions,
      })
      : recordDraft.content;
    setSavingRecord(true);
    try {
      await api("/medical-records", {
        method: "POST",
        body: JSON.stringify({
          appointmentId: recordDraft.appointmentId,
          recordType: recordDraft.recordType,
          title: recordDraft.title,
          content,
        }),
      });
      const { records: updatedRecords } = await api("/medical-records");
      setRecords(updatedRecords || []);
      setRecordDraft(emptyDraft);
      setNotice(recordDraft.recordType === "prescription" ? "Prescription saved to the patient’s secure record." : "Clinical record saved securely.");
    } catch (requestError) {
      setActionError(requestError.message);
    } finally {
      setSavingRecord(false);
    }
  };

  if (loading) return <div className="loading-line page-loading">Preparing your doctor dashboard…</div>;
  if (!doctor) return <div className="doctor-load-error"><p className="inline-error" role="alert">{actionError || "Your doctor profile could not be loaded."}</p><button type="button" className="button button-outline" onClick={() => loadWorkspace()}>Try again</button></div>;
  const approved = !doctor.approvalStatus || doctor.approvalStatus === "approved";

  return (
    <div className="doctor-portal">
      {actionError && <div className="inline-error error-banner" role="alert">{actionError}</div>}
      {notice && <div className="success-banner" role="status"><span>✓</span>{notice}<button type="button" onClick={() => setNotice("")} aria-label="Dismiss">×</button></div>}
      {!approved ? (
        <section className="doctor-review-state" id="doctor-overview">
          <span className="doctor-kicker">CLINICIAN REGISTRATION</span>
          <div className="doctor-review-symbol"><DoctorIcon name="hospital" /></div>
          <h1>{doctor?.approvalStatus === "pending" ? "Your profile is under review" : "Your profile needs attention"}</h1>
          <p>{doctor?.approvalStatus === "pending" ? "The hospital team is verifying your credentials. Appointment and patient tools become available after approval." : "Your registration was not approved. Please contact the hospital administrator for help."}</p>
          <StatusBadge status={doctor?.approvalStatus || "pending"} />
          <Link className="button button-primary" to="/profile">Review your profile</Link>
        </section>
      ) : (
        <>
          <header className="doctor-page-heading flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
            <div>
              <span className="text-xs font-semibold tracking-[0.16em] text-blue-700 uppercase">MEDIBOOK · DOCTOR WORKSPACE</span>
              <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">Clinical dashboard</h1>
              <p className="mt-1 text-sm text-slate-500">Appointments, patient care, and practice activity in one place.</p>
            </div>
            <div className="doctor-page-heading-actions flex items-center gap-3">
              <span className={`doctor-live-status ${connection}`}><i />{connection === "live" ? "Live updates" : "Auto-refresh enabled"}</span>
              <ThemeToggleButton />
              <NotificationBell user={user} />
              <Link className="button button-outline button-small" to="/profile">My profile</Link>
              <button type="button" className="doctor-refresh-button" onClick={() => refreshRealtime()} disabled={refreshing} aria-label="Refresh dashboard data">
                {refreshing ? "Refreshing…" : "Refresh"}
              </button>
            </div>
          </header>
          <section className="doctor-welcome" id="doctor-overview">
            <div className="doctor-welcome-copy">
              <span className="doctor-kicker">DOCTOR WORKSPACE</span>
              <span className={`doctor-live-status ${connection}`}><i />{connection === "live" ? "Live updates" : "Auto-refresh enabled"}</span>
              <h1>Good {new Date().getHours() < 12 ? "morning" : new Date().getHours() < 17 ? "afternoon" : "evening"}, Dr. {doctor?.name?.replace(/^Dr\.\s*/i, "") || user?.name || "Doctor"}</h1>
              <p>Your clinical day, appointments, and patient follow-up in one place.</p>
              <div className="doctor-welcome-actions">
                <a className="button button-primary" href="#doctor-appointments">View appointments <span aria-hidden="true">→</span></a>
                <a className="button button-outline" href="#doctor-call-nurse">Call Nurse</a>
                <Link className="button button-outline" to="/doctor/ai-copilot">AI Copilot &amp; Ambient Notes</Link>
                <Link className="button button-outline" to="/iot-monitoring">Live IoT Vitals</Link>
                <Link className="button button-outline" to="/profile">Edit profile</Link>
              </div>
            </div>
            <div className="doctor-profile-summary">
              <DoctorImage src={doctor?.image} name={doctor?.name} alt="" className="doctor-workspace-photo" />
              <div><strong>{doctor?.name || user?.name}</strong><span>{doctor?.speciality || "Specialist"}</span><small>{doctor?.hospital?.name || "Hospital location"}</small></div>
              <StatusBadge status={doctor?.isActive === false ? "inactive" : "approved"} />
            </div>
          </section>

          {dashboardError && <div className="inline-error error-banner" role="alert">Dashboard statistics could not be loaded: {dashboardError}</div>}
          {appointmentError && <div className="inline-error error-banner" role="alert">Appointments could not be loaded: {appointmentError}</div>}
          <div className="doctor-metric-grid">
            <MetricCard label="Total appointments" value={metrics.totalAppointments ?? "—"} note="All-time bookings" icon="calendar" />
            <MetricCard label="Today's appointments" value={metrics.todayAppointments ?? "—"} note={todayAppointmentError ? "Today's visits unavailable" : `${todayAppointments.length} active visit${todayAppointments.length === 1 ? "" : "s"} in schedule`} icon="patient" tone="mint" />
            <MetricCard label="Pending requests" value={metrics.pendingRequests ?? "—"} note="Awaiting your response" icon="clock" tone="amber" />
            <MetricCard label="Confirmed" value={metrics.confirmedAppointments ?? "—"} note="Visits awaiting check-in" icon="check" />
            <MetricCard label="Checked in" value={metrics.checkedInAppointments ?? "—"} note="Patients in the clinic" icon="patient" tone="mint" />
            <MetricCard label="In consultation" value={metrics.inConsultationAppointments ?? "—"} note="Consultations underway" icon="clock" tone="violet" />
            <MetricCard label="Completed visits" value={metrics.completedConsultations ?? "—"} note="Consultations completed" icon="check" tone="violet" />
            <MetricCard label="Cancelled" value={metrics.cancelledAppointments ?? "—"} note="Cancelled appointments" icon="calendar" tone="amber" />
            <MetricCard label="No-show" value={metrics.noShowAppointments ?? "—"} note="Patients who did not attend" icon="clock" tone="amber" />
            <MetricCard label="Paid booking value" value={metrics.paidAppointmentValue == null ? "—" : currency(metrics.paidAppointmentValue)} note={`${metrics.paidAppointmentCount ?? "—"} verified paid booking${metrics.paidAppointmentCount === 1 ? "" : "s"}`} icon="money" tone="mint" />
            <MetricCard label="Patient rating" value={metrics.averageRating == null ? "—" : Number(metrics.averageRating).toFixed(1)} note={`${reviewsError ? "—" : reviewCount} patient review${reviewCount === 1 ? "" : "s"}`} icon="star" tone="amber" />
          </div>

          <div className="doctor-overview-grid">
            <section className="doctor-card doctor-trend-card">
              <div className="doctor-section-heading"><div><span className="doctor-kicker">APPOINTMENT ACTIVITY</span><h2>{trendPeriod === "week" ? "Weekly overview" : "Monthly overview"}</h2><p>{trendPeriod === "week" ? "Appointments over the last seven days." : "Appointments over the last 30 days."}</p></div><div className="doctor-chart-actions"><div className="doctor-view-switch" role="group" aria-label="Analytics period"><button type="button" aria-pressed={trendPeriod === "week"} onClick={() => setTrendPeriod("week")}>7 days</button><button type="button" aria-pressed={trendPeriod === "month"} onClick={() => setTrendPeriod("month")}>30 days</button></div><button type="button" className="doctor-refresh-button" onClick={() => refreshRealtime()} disabled={refreshing}>{refreshing ? "Refreshing…" : "Refresh"}</button></div></div>
              {dashboard ? <div className={`doctor-trend-chart ${trendPeriod}`} role="img" aria-label={`Appointments for the last ${trendDays} days`}>
                {trend.map((item) => <div className="doctor-trend-column" key={item.date} title={`${item.date}: ${item.count} appointments`}><strong>{item.count}</strong><span className="doctor-trend-bar"><i style={{ height: `${item.count ? Math.max(8, item.count / trendMaximum * 100) : 3}%` }} /></span><small>{trendPeriod === "month" ? item.date.slice(-2) : new Intl.DateTimeFormat("en", { weekday: "short", timeZone: "UTC" }).format(new Date(`${item.date}T00:00:00.000Z`))}</small></div>)}
              </div> : <p className="doctor-empty-state">Appointment activity is unavailable.</p>}
            </section>
            <section className="doctor-card doctor-today-card">
              <div className="doctor-section-heading"><div><span className="doctor-kicker">TODAY · {today}</span><h2>Today's schedule</h2></div><a href="#doctor-appointments">See all</a></div>
              {todayAppointments.length ? <div className="doctor-compact-list">
                {todayAppointments.slice(0, 5).map((item) => <div className="doctor-compact-row" key={item._id}><span className="doctor-compact-time">{item.slot}</span><span><strong>{item.patient?.user?.name || "Patient"}</strong><small>{item.visitType === "online" ? "Online appointment" : "In person"} · {item.patient?.phone || item.patient?.user?.phone || "No phone on file"}</small></span><StatusBadge status={item.status} /></div>)}
              </div> : <p className="doctor-empty-state">{todayAppointmentError ? "Today's appointments are unavailable." : "No active appointments for today."}</p>}
            </section>
          </div>

          <section className="doctor-card" id="doctor-queue" aria-labelledby="doctor-queue-title">
            <div className="doctor-section-heading">
              <div><span className="doctor-kicker">TODAY'S PATIENT FLOW</span><h2 id="doctor-queue-title">Patient queue</h2><p>Persistent tokens, check-in order, live serving status, and estimated waits for today.</p></div>
              <div className="doctor-queue-header-actions">
                <button type="button" className="button button-outline button-small" disabled={Boolean(queueAction)} onClick={() => setQueuePaused(!queueSnapshot?.isPaused)}>{queueSnapshot?.isPaused ? "Resume queue" : "Pause queue"}</button>
                <button type="button" className="button button-primary button-small" disabled={Boolean(queueAction) || Boolean(queueSnapshot?.isPaused) || Boolean(queueSnapshot?.currentServing) || !canCallNext} onClick={callNextPatient}>{queueAction === "calling-next" ? "Calling…" : "Call next patient"}</button>
              </div>
            </div>
            <div className="doctor-queue-settings">
              <span><strong>{queueWaitingCount}</strong> checked in</span>
              <span><strong>{queueConsultingCount}</strong> in consultation</span>
              <span><strong>{queueSnapshot?.scheduledCount || 0}</strong> active visits</span>
              <span><strong>{queueSnapshot?.currentServing?.queueToken ? `#${queueSnapshot.currentServing.queueToken}` : "—"}</strong> now serving</span>
              <form onSubmit={saveAverageConsultation}>
                <label>Average visit
                  <input type="number" min="5" max="120" step="1" value={averageConsultationInput} onChange={(event) => setAverageConsultationInput(event.target.value)} disabled={Boolean(queueAction)} />
                  <span>min</span>
                </label>
                <button type="submit" className="button button-outline button-small" disabled={Boolean(queueAction)}>{queueAction === "saving-duration" ? "Saving…" : "Save estimate"}</button>
              </form>
            </div>
            {queueError ? <p className="doctor-empty-state" role="alert">Today's queue could not be loaded: {queueError}</p> : queueAppointments.length ? (
              <div className="doctor-queue-list" aria-live="polite">
                {queueAppointments.map((item) => (
                  <article className="doctor-queue-row" key={item.appointmentId}>
                    <span className="sr-only">Queue token {item.queueToken || item.position}</span>
                    <span className="doctor-queue-position" aria-hidden="true">{item.queueToken ? `#${item.queueToken}` : String(item.position).padStart(2, "0")}</span>
                    <div className="doctor-queue-patient">
                      <strong>{item.patientName || "Patient"}</strong>
                      <span>{item.slot} · {item.visitType === "online" ? "Online appointment" : "In person"} · {item.patientsAhead} ahead{item.estimatedWaitMinutes == null ? " · estimate paused" : ` · about ${item.estimatedWaitMinutes} min`}</span>
                    </div>
                    <StatusBadge status={item.status} />
                    <div className="doctor-queue-actions">
                      {item.status === "confirmed" && item.visitType === "online" && item.appointmentId === queueSnapshot?.nextCallableAppointmentId && <button type="button" className="button button-primary button-small" disabled={savingAppointment === item.appointmentId || Boolean(queueSnapshot?.isPaused)} onClick={() => updateAppointment(item.appointmentId, "in-consultation")}>Start consultation</button>}
                      {item.status === "confirmed" && item.visitType !== "online" && <button type="button" className="button button-outline button-small" disabled={savingAppointment === item.appointmentId} onClick={() => updateAppointment(item.appointmentId, "checked-in")}>Mark arrived</button>}
                      {item.status === "checked-in" && item.appointmentId === queueSnapshot?.nextCallableAppointmentId && <button type="button" className="button button-primary button-small" disabled={savingAppointment === item.appointmentId || Boolean(queueSnapshot?.isPaused) || Boolean(queueSnapshot?.currentServing)} onClick={() => updateAppointment(item.appointmentId, "in-consultation")}>Start consultation</button>}
                      {item.status === "in-consultation" && <button type="button" className="button button-outline button-small" disabled={savingAppointment === item.appointmentId} onClick={() => updateAppointment(item.appointmentId, "complete")}>Complete visit</button>}
                    </div>
                    <QueuePriorityControl item={item} saving={queueAction === `priority:${item.appointmentId}`} onSave={updateQueuePriority} />
                  </article>
                ))}
              </div>
            ) : <p className="doctor-empty-state">{todayAppointmentError ? "Today's schedule is unavailable." : "No active appointments are scheduled for today."}</p>}
          </section>

          <section className="doctor-card" id="doctor-appointments">
            <div className="doctor-section-heading doctor-appointments-heading">
              <div><span className="doctor-kicker">VISIT MANAGEMENT</span><h2>Appointments</h2><p>Manage appointment status, scheduling, and patient follow-up. {appointmentPage.total} total records.</p></div>
              <div className="doctor-view-switch" role="group" aria-label="Appointment view">
                <button type="button" aria-pressed={appointmentView === "list"} onClick={() => { setAppointmentView("list"); setAppointmentPage((current) => ({ ...current, page: 1 })); }}>List</button>
                <button type="button" aria-pressed={appointmentView === "calendar"} onClick={() => { setAppointmentView("calendar"); setAppointmentPage((current) => ({ ...current, page: 1 })); }}>Calendar</button>
              </div>
            </div>
            <form className="doctor-filter-row" onSubmit={(event) => { event.preventDefault(); setAppointmentSearch(appointmentSearchInput.trim()); setAppointmentPage((current) => ({ ...current, page: 1 })); }}>
              <label className="doctor-search-field">Search patient, phone, or appointment ID<input type="search" value={appointmentSearchInput} onChange={(event) => setAppointmentSearchInput(event.target.value)} placeholder="Search appointments" /></label>
              <label>Status<select value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value); setAppointmentPage((current) => ({ ...current, page: 1 })); }}>{appointmentStatuses.map((status) => <option key={status} value={status}>{status === "all" ? "All statuses" : status.replaceAll("-", " ")}</option>)}</select></label>
              {appointmentView === "list" && <label>Date<input type="date" value={dateFilter} onChange={(event) => { setDateFilter(event.target.value); setAppointmentPage((current) => ({ ...current, page: 1 })); }} /></label>}
              <button type="submit" className="button button-outline button-small">Search</button>
              {(appointmentSearch || statusFilter !== "all" || dateFilter || patientFilter) && <button type="button" className="doctor-clear-filter" onClick={() => { setAppointmentSearch(""); setAppointmentSearchInput(""); setStatusFilter("all"); setDateFilter(""); setPatientFilter(""); setAppointmentPage((current) => ({ ...current, page: 1 })); }}>Clear filters</button>}
              {patientFilter && <button type="button" className="doctor-clear-filter" onClick={() => { setPatientFilter(""); setAppointmentPage((current) => ({ ...current, page: 1 })); }}>Clear patient filter</button>}
            </form>
            {appointmentView === "calendar" && <div className="doctor-calendar-controls">
              <div className="doctor-view-switch" role="group" aria-label="Calendar period">
                {["daily", "weekly", "monthly"].map((mode) => <button type="button" key={mode} aria-pressed={calendarMode === mode} onClick={() => { setCalendarMode(mode); setAppointmentPage((current) => ({ ...current, page: 1 })); }}>{mode}</button>)}
              </div>
              <div className="doctor-calendar-nav">
                <button type="button" onClick={() => { setCalendarDate((current) => shiftCalendar(current, calendarMode, -1)); setAppointmentPage((current) => ({ ...current, page: 1 })); }} aria-label="Previous calendar period">←</button>
                <input aria-label="Calendar date" type="date" value={calendarDate} onChange={(event) => { setCalendarDate(event.target.value); setAppointmentPage((current) => ({ ...current, page: 1 })); }} />
                <button type="button" onClick={() => { setCalendarDate((current) => shiftCalendar(current, calendarMode, 1)); setAppointmentPage((current) => ({ ...current, page: 1 })); }} aria-label="Next calendar period">→</button>
              </div>
            </div>}
            {appointmentView === "calendar" ? <div className={`doctor-week-calendar ${calendarMode}`}>
              {calendarDates.map((date) => {
                const dayAppointments = filteredAppointments.filter((item) => dayKey(item.date) === date);
                const dayAvailability = availability.find((day) => dayKey(day.date) === date);
                const openSlots = (dayAvailability?.slots || []).filter((slot) => !slot.isBooked);
                return <div className={`doctor-calendar-day${date.slice(0, 7) !== calendarDate.slice(0, 7) ? " outside-month" : ""}`} key={date}>
                  <button type="button" className="doctor-calendar-date" onClick={() => { setDateFilter(date); setAppointmentView("list"); setAppointmentPage((current) => ({ ...current, page: 1 })); }}>
                    <strong>{new Intl.DateTimeFormat("en", { weekday: "short", day: "numeric", month: calendarMode === "monthly" ? undefined : "short", timeZone: "UTC" }).format(new Date(`${date}T00:00:00.000Z`))}</strong>
                  </button>
                  {dayAvailability?.isBlocked ? <span className="doctor-calendar-empty">Blocked</span> : <>
                    {openSlots.length > 0 && <div className="doctor-calendar-open-slots"><small>Open</small>{openSlots.slice(0, 3).map((slot) => <span key={slot.startAt}>{slot.startAt}</span>)}{openSlots.length > 3 && <small>+{openSlots.length - 3} more</small>}</div>}
                    {dayAppointments.length ? dayAppointments.slice(0, 4).map((item) => <button type="button" className="doctor-calendar-appointment" key={item._id} onClick={() => { setAppointmentView("list"); setDateFilter(date); setAppointmentPage((current) => ({ ...current, page: 1 })); }}><b>{item.slot}</b><span>{item.patient?.user?.name || "Patient"}</span><small>{item.status}</small></button>) : <span className="doctor-calendar-empty">{appointmentError ? "Unavailable" : openSlots.length ? "No bookings" : "No schedule"}</span>}
                  </>}
                </div>;
              })}
            </div> : <div className="doctor-appointment-list">
              {filteredAppointments.map((item) => <article className="doctor-appointment-card" key={item._id}>
                <div className="doctor-appointment-date"><strong>{item.slot}</strong><span>{formatDate(item.date)}</span></div>
                <div className="doctor-appointment-patient"><strong>{item.patient?.user?.name || "Patient"}</strong><span>{item.patient?.phone || item.patient?.user?.phone || "No phone on file"}{item.patient?.age ? ` · ${item.patient.age} yrs` : ""}{item.patient?.gender ? ` · ${item.patient.gender}` : ""}</span><small>{item.hospital?.name || doctor?.hospital?.name || "Hospital"} · {item.department?.name || doctor?.department?.name || doctor?.speciality || "Department"}</small><small>{item.visitType === "online" ? "Online appointment" : "In-person appointment"} · {item.paymentStatus || "unpaid"}</small></div>
                <StatusBadge status={item.status} />
                {item.priority && item.priority !== "normal" && <span className={`doctor-priority doctor-priority-${item.priority}`}>{item.priority} priority</span>}
                <div className="doctor-appointment-actions">
                  {item.status === "pending" && <><button type="button" className="button button-primary button-small" disabled={savingAppointment === item._id} onClick={() => updateAppointment(item._id, "confirmed")}>Accept</button><button type="button" className="button button-outline button-small" disabled={savingAppointment === item._id} onClick={() => { setRejectAppointmentId(rejectAppointmentId === item._id ? "" : item._id); setRejectReason(""); setCancelAppointmentId(""); }}>Decline</button></>}
                  {item.status === "confirmed" && item.visitType !== "online" && dayKey(item.date) === today && <button type="button" className="button button-primary button-small" disabled={savingAppointment === item._id} onClick={() => updateAppointment(item._id, "checked-in")}>Check in</button>}
                  {item.status === "confirmed" && item.visitType === "online" && item._id === queueSnapshot?.nextCallableAppointmentId && <button type="button" className="button button-primary button-small" disabled={savingAppointment === item._id} onClick={() => updateAppointment(item._id, "in-consultation")}>Start consultation</button>}
                  {item.status === "checked-in" && item._id === queueSnapshot?.nextCallableAppointmentId && <button type="button" className="button button-primary button-small" disabled={savingAppointment === item._id} onClick={() => updateAppointment(item._id, "in-consultation")}>Start consultation</button>}
                  {item.status === "in-consultation" && <button type="button" className="button button-primary button-small" disabled={savingAppointment === item._id} onClick={() => updateAppointment(item._id, "complete")}>Complete visit</button>}
                  {item.status === "confirmed" && appointmentStarted(item.date, item.slot, timeZone, today) && <button type="button" className="button button-outline button-small" disabled={savingAppointment === item._id} onClick={() => updateAppointment(item._id, "no-show", "Patient did not attend.")}>Mark no-show</button>}
                  {["pending", "confirmed"].includes(item.status) && <><button type="button" className="button button-outline button-small" onClick={() => { setRescheduleAppointmentId(rescheduleAppointmentId === item._id ? "" : item._id); setCancelAppointmentId(""); setRejectAppointmentId(""); setRescheduleDate(""); setRescheduleSlot(""); setAlternativeSlots([]); }}>Reschedule</button><button type="button" className="button button-outline button-small" onClick={() => { setCancelAppointmentId(cancelAppointmentId === item._id ? "" : item._id); setRescheduleAppointmentId(""); setRejectAppointmentId(""); setCancelReason(""); }}>Cancel visit</button></>}
                  {item.status === "completed" && <><button type="button" className="button button-outline button-small" onClick={() => openRecordForm(item._id, "note")}>Add clinical note</button><button type="button" className="button button-outline button-small" onClick={() => openRecordForm(item._id, "prescription")}>Write prescription</button><button type="button" className="button button-outline button-small" onClick={() => { setFollowUpAppointmentId(followUpAppointmentId === item._id ? "" : item._id); setFollowUpDate(""); setFollowUpSlot(""); }}>Schedule follow-up</button></>}
                  {item.patient?._id && <button type="button" className="button button-primary button-small" onClick={() => setChartPatient({ patientId: item.patient._id, appointmentId: item._id })}>Patient Chart</button>}
                  <button type="button" className="button button-outline button-small" onClick={() => openAppointmentDetails(item._id)}>{detailsAppointmentId === item._id ? "Hide details" : "Appointment details"}</button>
                </div>
                {rejectAppointmentId === item._id && <form className="doctor-record-composer" onSubmit={rejectAppointment}>
                  <div className="doctor-section-heading"><div><h3>Decline appointment</h3><p>Share a reason with the patient.</p></div><button type="button" className="doctor-clear-filter" onClick={() => setRejectAppointmentId("")}>Close</button></div>
                  <label className="doctor-record-content">Reason for declining<textarea value={rejectReason} onChange={(event) => setRejectReason(event.target.value)} minLength="2" maxLength="500" rows="3" required /></label>
                  <button type="submit" className="button button-outline button-small" disabled={savingAppointment === item._id}>{savingAppointment === item._id ? "Declining…" : "Confirm decline"}</button>
                </form>}
                {rescheduleAppointmentId === item._id && <form className="doctor-record-composer" onSubmit={rescheduleAppointment}>
                  <div className="doctor-section-heading"><div><h3>Reschedule visit</h3><p>Only published, currently open times can be selected.</p></div><button type="button" className="doctor-clear-filter" onClick={() => setRescheduleAppointmentId("")}>Close</button></div>
                  <div className="doctor-composer-fields"><label>New date<input type="date" min={hospitalDate(1, timeZone)} max={hospitalDate(30, timeZone)} value={rescheduleDate} onChange={(event) => { setRescheduleDate(event.target.value); setRescheduleSlot(""); setAlternativeSlots([]); }} required /></label><label>Available time<select value={rescheduleSlot} onChange={(event) => setRescheduleSlot(event.target.value)} disabled={!rescheduleDate} required><option value="">Choose a published slot</option>{(availability.find((day) => dayKey(day.date) === rescheduleDate && !day.isBlocked)?.slots || []).filter((slot) => !slot.isBooked).map((slot) => <option value={slot.startAt} key={slot.startAt}>{slot.startAt}</option>)}</select></label></div>
                  {rescheduleDate && !(availability.find((day) => dayKey(day.date) === rescheduleDate)?.slots || []).some((slot) => !slot.isBooked) && <p className="doctor-form-note">No open times are published for this date. Check availability before rescheduling.</p>}
                  {alternativeSlots.length > 0 && <div className="doctor-alternative-slots"><strong>Suggested openings</strong>{alternativeSlots.map((slot) => <button type="button" key={`${slot.date}-${slot.slot}`} onClick={() => { setRescheduleDate(slot.date); setRescheduleSlot(slot.slot); }}>{formatDate(slot.date)} · {slot.slot}</button>)}</div>}
                  <button type="submit" className="button button-primary button-small" disabled={savingAppointment === item._id || !rescheduleSlot}>{savingAppointment === item._id ? "Updating…" : "Confirm new time"}</button>
                </form>}
                {cancelAppointmentId === item._id && <form className="doctor-record-composer" onSubmit={cancelAppointment}>
                  <div className="doctor-section-heading"><div><h3>Cancel appointment</h3><p>A reason is shared with the patient in their notification.</p></div><button type="button" className="doctor-clear-filter" onClick={() => setCancelAppointmentId("")}>Close</button></div>
                  <label className="doctor-record-content">Cancellation reason<textarea value={cancelReason} onChange={(event) => setCancelReason(event.target.value)} minLength="2" maxLength="500" rows="3" required /></label>
                  <button type="submit" className="button button-outline button-small" disabled={savingAppointment === item._id}>{savingAppointment === item._id ? "Cancelling…" : "Confirm cancellation"}</button>
                </form>}
                {followUpAppointmentId === item._id && <form className="doctor-record-composer" onSubmit={scheduleFollowUp}>
                  <div className="doctor-section-heading"><div><h3>Request a follow-up</h3><p>The patient receives a pending follow-up request; it is not automatically confirmed or paid.</p></div><button type="button" className="doctor-clear-filter" onClick={() => setFollowUpAppointmentId("")}>Close</button></div>
                  <div className="doctor-composer-fields"><label>Date<input type="date" min={hospitalDate(1, timeZone)} max={hospitalDate(30, timeZone)} value={followUpDate} onChange={(event) => { setFollowUpDate(event.target.value); setFollowUpSlot(""); }} required /></label><label>Available time<select value={followUpSlot} onChange={(event) => setFollowUpSlot(event.target.value)} disabled={!followUpDate} required><option value="">Choose an open slot</option>{(availability.find((day) => dayKey(day.date) === followUpDate && !day.isBlocked)?.slots || []).filter((slot) => !slot.isBooked).map((slot) => <option key={slot.startAt} value={slot.startAt}>{slot.startAt}</option>)}</select></label></div>
                  <button type="submit" className="button button-primary button-small" disabled={savingAppointment === item._id || !followUpSlot}>{savingAppointment === item._id ? "Sending request…" : "Send follow-up request"}</button>
                </form>}
                {detailsAppointmentId === item._id && <div className="doctor-record-composer doctor-appointment-detail-panel">
                  {detailsLoading ? <p className="doctor-empty-state">Loading authorized patient details…</p> : detailsError ? <p className="inline-error" role="alert">{detailsError}</p> : appointmentDetails && <>
                    <div className="doctor-section-heading"><div><h3>Appointment and patient details</h3><p>Access is limited to the assigned doctor and authorized staff.</p></div></div>
                    <div className="doctor-detail-facts"><span><small>APPOINTMENT ID</small><strong>{item._id}</strong></span><span><small>BOOKED</small><strong>{formatDate(item.createdAt || item.date)}</strong></span><span><small>HOSPITAL / DEPARTMENT</small><strong>{item.hospital?.name || doctor?.hospital?.name || "Hospital"} · {item.department?.name || doctor?.department?.name || doctor?.speciality || "Department"}</strong></span><span><small>PAYMENT</small><strong>{item.paymentStatus || "unpaid"} · {currency(item.amount)}</strong></span><span><small>REASON FOR VISIT</small><strong>{item.reasonForVisit || "Not provided"}</strong></span><span><small>PRIORITY</small><strong>{item.priority || "normal"}</strong></span></div>
                    <div className="doctor-patient-private-history"><strong>Patient medical history</strong><p>{appointmentDetails.patient.medicalHistory || "No medical history has been recorded."}</p></div>
                    <div className="doctor-patient-private-history"><strong>Recent visits with you</strong>{appointmentDetails.history.length ? appointmentDetails.history.map((visit) => <p key={`${visit._id}-${visit.date}`}>{formatDate(visit.date)} · {visit.slot} · {visit.status}{visit.reasonForVisit ? ` · ${visit.reasonForVisit}` : ""}</p>) : <p>No previous visits with you.</p>}</div>
                    <div className="doctor-patient-private-history"><strong>Medical records and reports</strong>{patientRecords.map((record) => <details className="doctor-record-item" key={record.id}><summary><span><strong>{record.title}</strong><small>{record.category || record.recordType} · {formatDate(record.recordDate || record.createdAt)}</small></span><span>Open record</span></summary><p>{formatPrescriptionContent(record.content)}</p>{record.file && <div className="doctor-private-file-actions"><button type="button" className="doctor-print-button" onClick={() => void accessPrivateFile(record, "preview")}>Preview private file</button><button type="button" className="doctor-print-button" onClick={() => void accessPrivateFile(record, "download")}>Download private file</button></div>}</details>)}{!patientRecords.length && <p>No records are available to you. Patient-uploaded records appear only after the patient shares them.</p>}</div>
                    <form className="doctor-record-composer doctor-medical-file-form" onSubmit={(event) => uploadPatientFile(item._id, event)}>
                      <div className="doctor-section-heading"><div><h3>Upload a patient document</h3><p>Only the assigned doctor can add documents to this appointment.</p></div></div>
                      <div className="doctor-composer-fields">
                        <label>Title<input value={medicalFileDraft.title} onChange={(event) => setMedicalFileDraft({ ...medicalFileDraft, title: event.target.value })} maxLength="160" placeholder={medicalFileDraft.file?.name || "Document title"} /></label>
                        <label>Category<select value={medicalFileDraft.category} onChange={(event) => setMedicalFileDraft({ ...medicalFileDraft, category: event.target.value })}><option value="lab-result">Lab report</option><option value="scan-report">Scan report</option><option value="prescription">Prescription</option><option value="discharge-summary">Discharge summary</option><option value="other">Other</option></select></label>
                        <label>Date<input type="date" value={medicalFileDraft.recordDate} onChange={(event) => setMedicalFileDraft({ ...medicalFileDraft, recordDate: event.target.value })} required /></label>
                        <label className="doctor-composer-wide">Description<textarea value={medicalFileDraft.description} onChange={(event) => setMedicalFileDraft({ ...medicalFileDraft, description: event.target.value })} maxLength="10000" rows="2" /></label>
                        <label className="doctor-composer-wide">PDF, JPEG, or PNG<input id="doctor-medical-file-input" type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" onChange={(event) => setMedicalFileDraft({ ...medicalFileDraft, file: event.target.files?.[0] || null })} required /></label>
                      </div>
                      <button type="submit" className="button button-outline button-small" disabled={uploadingMedicalFile}>{uploadingMedicalFile ? "Uploading securely…" : "Upload to patient record"}</button>
                    </form>
                    {item.statusHistory?.length > 0 && <div className="doctor-patient-private-history"><strong>Status history</strong>{item.statusHistory.map((entry, index) => <p key={`${entry.changedAt}-${index}`}>{entry.action === "rescheduled" ? "Rescheduled" : entry.status.replaceAll("-", " ")} · {new Date(entry.changedAt).toLocaleString()}{entry.reason ? ` · ${entry.reason}` : ""}</p>)}</div>}
                  </>}
                </div>}
                {recordDraft.appointmentId === item._id && <form className="doctor-record-composer" onSubmit={saveRecord}>
                  <div className="doctor-section-heading"><div><h3>{recordDraft.recordType === "prescription" ? "New prescription" : "New clinical record"}</h3><p>Saved to the patient's encrypted medical record.</p></div><button type="button" className="doctor-clear-filter" onClick={() => setRecordDraft(emptyDraft)}>Close</button></div>
                  <div className="doctor-composer-fields"><label>Record type<select value={recordDraft.recordType} onChange={(event) => setRecordDraft({ ...recordDraft, recordType: event.target.value })}><option value="note">Clinical note</option><option value="prescription">Prescription</option><option value="lab-result">Lab result</option><option value="document">Document note</option></select></label><label>Title<input value={recordDraft.title} onChange={(event) => setRecordDraft({ ...recordDraft, title: event.target.value })} minLength="2" maxLength="160" required /></label></div>
                  {recordDraft.recordType === "prescription" ? <div className="doctor-composer-fields">
                    <label>Diagnosis<input value={recordDraft.diagnosis} onChange={(event) => setRecordDraft({ ...recordDraft, diagnosis: event.target.value })} maxLength="300" required /></label>
                    <div className="doctor-medicine-editor">
                      {recordDraft.medicines.map((medicine, index) => <fieldset className="doctor-medicine-row" key={`medicine-${index}`}><legend>Medicine {index + 1}</legend>
                        <label>Name<input value={medicine.name} onChange={(event) => setRecordDraft((current) => ({ ...current, medicines: current.medicines.map((item, itemIndex) => itemIndex === index ? { ...item, name: event.target.value } : item) }))} maxLength="300" required /></label>
                        <label>Dosage<input value={medicine.dosage} onChange={(event) => setRecordDraft((current) => ({ ...current, medicines: current.medicines.map((item, itemIndex) => itemIndex === index ? { ...item, dosage: event.target.value } : item) }))} placeholder="As prescribed" maxLength="100" required /></label>
                        <label>Frequency<input value={medicine.frequency} onChange={(event) => setRecordDraft((current) => ({ ...current, medicines: current.medicines.map((item, itemIndex) => itemIndex === index ? { ...item, frequency: event.target.value } : item) }))} placeholder="e.g. twice daily" maxLength="100" required /></label>
                        <label>Duration<input value={medicine.duration} onChange={(event) => setRecordDraft((current) => ({ ...current, medicines: current.medicines.map((item, itemIndex) => itemIndex === index ? { ...item, duration: event.target.value } : item) }))} placeholder="e.g. 5 days" maxLength="100" required /></label>
                        {recordDraft.medicines.length > 1 && <button type="button" className="doctor-clear-filter" onClick={() => setRecordDraft((current) => ({ ...current, medicines: current.medicines.filter((_, itemIndex) => itemIndex !== index) }))}>Remove medicine</button>}
                      </fieldset>)}
                      <button type="button" className="doctor-clear-filter doctor-add-medicine" onClick={() => setRecordDraft((current) => ({ ...current, medicines: [...current.medicines, { name: "", dosage: "", frequency: "", duration: "" }] }))}>Add another medicine</button>
                    </div>
                    <label className="doctor-composer-wide">Instructions<textarea value={recordDraft.instructions} onChange={(event) => setRecordDraft({ ...recordDraft, instructions: event.target.value })} maxLength="2000" rows="3" required /></label>
                  </div> : <label className="doctor-record-content">Record details<textarea value={recordDraft.content} onChange={(event) => setRecordDraft({ ...recordDraft, content: event.target.value })} minLength="1" maxLength="10000" rows="4" required /></label>}
                  <button type="submit" className="button button-primary button-small" disabled={savingRecord}>{savingRecord ? "Saving securely…" : "Save to patient record"}</button>
                </form>}
              </article>)}
              {!filteredAppointments.length && <p className="doctor-empty-state">{appointmentError ? "Appointments are unavailable. Refresh to try again." : "No appointments match these filters."}</p>}
            </div>}
            {appointmentsLoading && <p className="doctor-form-note" role="status">Updating appointment results…</p>}
            {appointmentPage.totalPages > 1 && <div className="doctor-pagination">
              <button type="button" className="button button-outline button-small" disabled={appointmentPage.page <= 1 || appointmentsLoading} onClick={() => setAppointmentPage((current) => ({ ...current, page: current.page - 1 }))}>Previous</button>
              <span>Page {appointmentPage.page} of {appointmentPage.totalPages} · {appointmentPage.total} appointments</span>
              <button type="button" className="button button-outline button-small" disabled={appointmentPage.page >= appointmentPage.totalPages || appointmentsLoading} onClick={() => setAppointmentPage((current) => ({ ...current, page: current.page + 1 }))}>Next</button>
            </div>}
          </section>

          <section className="doctor-card" id="doctor-patients">
            <div className="doctor-section-heading"><div><span className="doctor-kicker">PATIENT RELATIONSHIPS</span><h2>My patients</h2><p>Authorized patient charts, allergies, IoT vitals, and appointment history.</p></div><span className="doctor-record-count">{patients.length} patients shown</span></div>
            <label className="doctor-search-field">Search patients<input type="search" value={patientSearch} onChange={(event) => setPatientSearch(event.target.value)} placeholder="Name or phone number" /></label>
            <div className="doctor-patient-grid">{patients.map(({ patient, visits, lastVisit }) => <article className="doctor-patient-card" key={patient._id}><span className="doctor-patient-avatar">{(patient.user?.name || "P").slice(0, 1).toUpperCase()}</span><div><strong>{patient.user?.name || "Patient"}</strong><span>{patient.phone || patient.user?.phone || "Phone not shared"}</span><small>{visits} recent visit{visits === 1 ? "" : "s"} · Last seen {formatDate(lastVisit)}</small></div><div className="flex flex-wrap gap-2"><button type="button" className="button button-primary button-small" onClick={() => setChartPatient({ patientId: patient._id })}>Open Chart</button><button type="button" className="doctor-clear-filter" onClick={() => { setPatientFilter(patient._id); setStatusFilter("all"); setDateFilter(""); document.getElementById("doctor-appointments")?.scrollIntoView({ behavior: "smooth" }); }}>View visits</button></div></article>)}</div>
            {!patients.length && <p className="doctor-empty-state">{appointmentError ? "Patient activity is unavailable." : patientSearch ? "No patients match that search." : "Patient profiles will appear when appointments are booked."}</p>}
          </section>

          <CallNursePanel
            assignedPatients={assignedPatients}
            prefillPatient={callNursePrefill}
            nurseRequests={nurseRequests}
            onRequestsChanged={loadCoordinationData}
          />

          <section className="doctor-card" id="doctor-availability">
            <div className="doctor-section-heading"><div><span className="doctor-kicker">SCHEDULE MANAGEMENT</span><h2>Schedule & availability</h2><p>Publish appointment times by date. Booked days are protected from edits.</p></div></div>
            {availabilityError && <p className="inline-error" role="alert">{availabilityError}</p>}
            {availabilityLoading ? <p className="doctor-empty-state">Loading your saved availability…</p> : <form className="doctor-availability-form" onSubmit={saveAvailability}>
              <label>Appointment date<input type="date" min={hospitalDate(1, timeZone)} max={hospitalDate(30, timeZone)} value={availabilityDate} onChange={(event) => updateAvailabilityDate(event.target.value)} required /></label>
              {selectedAvailability?.isBlocked ? <div className="doctor-booked-day-note">This date is blocked{selectedAvailability.blockReason ? `: ${selectedAvailability.blockReason}` : "."}<button type="button" className="button button-outline button-small" disabled={savingAvailability} onClick={restoreAvailabilityDate}>{savingAvailability ? "Restoring…" : "Restore availability"}</button></div> : hasBookedAvailability ? <div className="doctor-booked-day-note">This date has booked visits. Its schedule is locked to protect existing reservations.</div> : <>
                <fieldset className="doctor-time-slots"><legend>Available times</legend>{availableTimeOptions.map((time) => <label key={time}><input type="checkbox" checked={availabilitySlots.includes(time)} onChange={() => setAvailabilitySlots((current) => current.includes(time) ? current.filter((slot) => slot !== time) : [...current, time].sort())} /><span>{time}</span></label>)}</fieldset>
                <div className="doctor-availability-actions"><button type="submit" className="button button-primary" disabled={savingAvailability || !availabilitySlots.length}>{savingAvailability ? "Saving schedule…" : "Save this date's availability"}</button><button type="button" className="button button-outline" disabled={savingAvailability} onClick={blockAvailabilityDate}>{savingAvailability ? "Updating…" : "Block this date"}</button></div>
                <label>Block note (optional)<input maxLength="300" value={availabilityBlockReason} onChange={(event) => setAvailabilityBlockReason(event.target.value)} placeholder="e.g. Clinic closed" /></label>
              </>}
              {selectedAvailability && !selectedAvailability.isBlocked && <div className="doctor-current-slots"><strong>Saved schedule</strong>{selectedAvailability.slots.map((slot) => <span className={slot.isBooked ? "booked" : ""} key={slot.startAt}>{slot.startAt}{slot.isBooked ? " · booked" : " · available"}</span>)}</div>}
              <p className="doctor-form-note">Times follow {timeZone}. Recurring weekly hours and break-time rules are not configured in the current scheduling API.</p>
            </form>}
          </section>

          <div className="doctor-detail-grid">
            <section className="doctor-card" id="doctor-prescriptions">
              <div className="doctor-section-heading"><div><span className="doctor-kicker">PRESCRIPTION HISTORY</span><h2>Prescriptions</h2><p>Secure prescriptions saved for your completed consultations.</p></div></div>
              <RecordList records={records.filter((record) => record.recordType === "prescription")} patientNames={patientNames} loading={false} error={recordsError} empty="No prescriptions saved yet." onPrint={setPrintRecord} />
            </section>
            <section className="doctor-card" id="doctor-records">
              <div className="doctor-section-heading"><div><span className="doctor-kicker">PRIVATE PATIENT FILES</span><h2>Medical records</h2><p>Clinical notes, lab results, and document notes you created.</p></div></div>
              <RecordList records={records.filter((record) => record.recordType !== "prescription")} patientNames={patientNames} loading={false} error={recordsError} empty="No clinical records saved yet." />
            </section>
          </div>

          <section className="doctor-card" id="doctor-payments">
            <div className="doctor-section-heading"><div><span className="doctor-kicker">PAYMENT ACTIVITY</span><h2>Earnings & payments</h2><p>Verified patient payment totals attached to your appointments.</p></div><strong className="doctor-payment-total">{currency(metrics.paidAppointmentValue)}</strong></div>
            <p className="doctor-form-note">This is paid booking value, not a doctor payout or settlement statement. The list shows recent paid visits from your appointment history.</p>
            {appointmentError ? <p className="doctor-empty-state">Payment activity is unavailable.</p> : paidAppointments.length ? <div className="doctor-payment-list">{paidAppointments.map((item) => <div className="doctor-payment-row" key={item._id}><span><strong>{item.patient?.user?.name || "Patient"}</strong><small>{formatDate(item.date)} · {item.slot}</small></span><StatusBadge status="paid" /><strong>{currency(item.amount)}</strong></div>)}</div> : <p className="doctor-empty-state">No verified paid appointments to show.</p>}
          </section>

          <section className="doctor-card" id="doctor-reviews">
            <div className="doctor-section-heading"><div><span className="doctor-kicker">PATIENT FEEDBACK</span><h2>Reviews & ratings</h2><p>Feedback submitted after completed consultations.</p></div><strong className="doctor-rating-total"><DoctorIcon name="star" />{Number(metrics.averageRating || 0).toFixed(1)} <small>({reviewCount})</small></strong></div>
            {reviewsError && <p className="inline-error" role="alert">{reviewsError}</p>}
            {reviews.length ? <div className="doctor-review-list">{reviews.map((review) => <article className="doctor-review-card" key={review.id}><div><strong>{review.patientName}</strong><span>{review.appointmentDate ? formatDate(review.appointmentDate) : formatDate(review.createdAt)}</span></div><span className="doctor-review-stars" aria-label={`${review.rating} out of 5 stars`}>{"★".repeat(review.rating)}<i>{"★".repeat(5 - review.rating)}</i></span><p>{review.comment || "The patient left a rating without a written comment."}</p></article>)}</div> : <p className="doctor-empty-state">{reviewsError ? "Reviews could not be loaded." : "No patient reviews yet."}</p>}
          </section>
        </>
      )}
      {printRecord && <article className="doctor-print-sheet">
        <span className="doctor-kicker">MEDIBOOK · CLINICAL PRESCRIPTION</span>
        <h1>{doctor?.name || user?.name}</h1>
        <p>{doctor?.speciality || "Doctor"} · {doctor?.hospital?.name || "Hospital"}</p>
        <hr />
        <h2>{printRecord.title}</h2>
        <p>Patient: {patientNames.get(printRecord.patient) || "Patient"}</p>
        <p>Date: {formatDate(printRecord.createdAt)}</p>
        <pre>{formatPrescriptionContent(printRecord.content)}</pre>
        <small>Generated from the patient's secure MediBook record.</small>
      </article>}
      {privateFilePreview && <div className="patient-record-preview-modal" role="dialog" aria-modal="true" aria-label={`Preview ${privateFilePreview.title}`}>
        <div className="patient-record-preview-dialog">
          <div className="patient-record-preview-heading"><strong>{privateFilePreview.title}</strong><button type="button" className="button button-outline button-small" onClick={() => setPrivateFilePreview(null)}>Close preview</button></div>
          <iframe title={`Private patient file: ${privateFilePreview.title}`} src={privateFilePreview.url} referrerPolicy="no-referrer" />
          <small>This authenticated preview link expires shortly. Close this window when finished.</small>
        </div>
      </div>}
      {chartPatient && (
        <DoctorPatientChartModal
          patientId={chartPatient.patientId}
          appointmentId={chartPatient.appointmentId || null}
          onClose={() => setChartPatient(null)}
          onCallNurse={(info) => {
            setCallNursePrefill(info);
            setChartPatient(null);
            window.setTimeout(() => {
              document.getElementById("doctor-call-nurse")?.scrollIntoView({ behavior: "smooth" });
            }, 80);
          }}
        />
      )}
    </div>
  );
}

function RecordList({ records, patientNames, loading, error, empty, onPrint }) {
  if (loading) return <p className="doctor-empty-state">Loading secure records…</p>;
  if (error) return <p className="inline-error" role="alert">Records could not be loaded: {error}</p>;
  if (!records.length) return <p className="doctor-empty-state">{empty}</p>;
  return <div className="doctor-record-list">{records.map((record) => (
    <details className="doctor-record-item" key={record.id}>
      <summary><span><strong>{record.title}</strong><small>{patientNames.get(record.patient) || "Patient"} · {formatDate(record.createdAt)}</small></span><span>Open record</span></summary>
      <p>{formatPrescriptionContent(record.content)}</p>
      {record.recordType === "prescription" && <button type="button" className="doctor-print-button" onClick={() => onPrint(record)}>Print / Save as PDF</button>}
    </details>
  ))}</div>;
}

export default DoctorDashboard;

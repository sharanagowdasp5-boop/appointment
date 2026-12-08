import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useApp } from "../contexts/AppContext";
import DoctorImage from "../Components/DoctorImage";
import useAppointmentUpdates from "../hooks/useAppointmentUpdates";
import { api, formatDate, hospitalDate } from "../api/client";

const activeStatuses = new Set(["pending", "confirmed", "checked-in", "in-consultation"]);

function getAppointmentDate(appointment) {
  const date = new Date(appointment.date);
  return Number.isNaN(date.valueOf()) ? "" : date.toISOString().slice(0, 10);
}

function money(value) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(value || 0);
}

export default function PatientDashboard() {
  const { user } = useApp();
  const [appointments, setAppointments] = useState([]);
  const [records, setRecords] = useState([]);
  const [hospitals, setHospitals] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    const [appointmentResult, recordResult, hospitalResult] = await Promise.allSettled([
      api("/appointments/me?pageSize=100"),
      api("/medical-records"),
      api("/hospitals"),
    ]);
    const failures = [];
    if (appointmentResult.status === "fulfilled") setAppointments(appointmentResult.value.appointments || []);
    else failures.push(appointmentResult.reason.message);
    if (recordResult.status === "fulfilled") setRecords(recordResult.value.records || []);
    else failures.push(recordResult.reason.message);
    if (hospitalResult.status === "fulfilled") setHospitals(hospitalResult.value.hospitals || []);
    else failures.push(hospitalResult.reason.message);
    setError(failures.join(" "));
    setLoading(false);
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);
  useAppointmentUpdates(refresh);

  const today = hospitalDate();
  const upcoming = useMemo(() => appointments
    .filter((item) => activeStatuses.has(item.status) && getAppointmentDate(item) >= today)
    .sort((first, second) => `${getAppointmentDate(first)} ${first.slot}`.localeCompare(`${getAppointmentDate(second)} ${second.slot}`)), [appointments, today]);
  const nextAppointment = upcoming[0];
  const completed = appointments.filter((item) => item.status === "completed");
  const pending = appointments.filter((item) => item.status === "pending");
  const recentRecords = records.slice(0, 4);

  return (
    <div className="patient-dashboard">
      <section className="patient-welcome">
        <div className="patient-welcome-copy">
          <span className="patient-eyebrow">YOUR PERSONAL CARE SPACE</span>
          <h1>Good to see you, {user?.name?.split(" ")[0] || "there"}.</h1>
          <p>Appointments, care records, and trusted support—together in one place.</p>
          <div className="patient-welcome-actions">
            <Link className="button button-primary" to="/doctors">Find a doctor <span aria-hidden="true">→</span></Link>
            <Link className="button button-glass" to="/my-appointment">View appointments</Link>
            <Link className="button button-glass" to="/patient/quick-book">Quick book a bed</Link>
          </div>
        </div>
        <div className="patient-welcome-art" aria-hidden="true">
          <span className="patient-art-ring ring-one" />
          <span className="patient-art-ring ring-two" />
          <span className="patient-art-cross">+</span>
          <span className="patient-art-caption">Care, made simpler</span>
        </div>
      </section>

      {error && <div className="inline-error error-banner" role="alert">Some dashboard information could not be loaded. {error}<button className="text-link" type="button" onClick={() => { setLoading(true); void refresh(); }}>Retry</button></div>}

      <section className="patient-metrics" aria-label="Your care summary">
        {[
          { label: "Upcoming visits", value: upcoming.length, icon: "◷", tone: "blue" },
          { label: "Awaiting confirmation", value: pending.length, icon: "⌛", tone: "amber" },
          { label: "Completed visits", value: completed.length, icon: "✓", tone: "teal" },
          { label: "Care records", value: records.length, icon: "▤", tone: "violet" },
        ].map((item) => (
          <article className={`patient-metric ${item.tone}`} key={item.label}>
            <span className="patient-metric-icon" aria-hidden="true">{item.icon}</span>
            <span><small>{item.label}</small><strong>{loading ? "—" : item.value}</strong></span>
          </article>
        ))}
      </section>

      <div className="patient-dashboard-grid">
        <section className="patient-panel next-visit-panel">
          <div className="patient-panel-heading">
            <div><span className="patient-eyebrow">YOUR NEXT STEP</span><h2>Next appointment</h2></div>
            <Link to="/my-appointment" className="patient-panel-link">All appointments <span aria-hidden="true">→</span></Link>
          </div>
          {loading ? <div className="patient-skeleton-card" aria-label="Loading appointment" /> : nextAppointment ? (
            <article className="patient-next-visit">
              <div className="patient-visit-date"><strong>{new Date(`${getAppointmentDate(nextAppointment)}T12:00:00`).toLocaleDateString("en", { day: "2-digit" })}</strong><span>{new Date(`${getAppointmentDate(nextAppointment)}T12:00:00`).toLocaleDateString("en", { month: "short" })}</span></div>
              <div className="patient-next-visit-main">
                <div className="patient-next-doctor">
                  <DoctorImage src={nextAppointment.doctor?.image} name={nextAppointment.doctor?.name || "Doctor"} alt="" />
                  <div><strong>{nextAppointment.doctor?.name || "Your doctor"}</strong><span>{nextAppointment.doctor?.speciality || "Care visit"}</span></div>
                </div>
                <p>{formatDate(nextAppointment.date)} · {nextAppointment.slot} · {nextAppointment.doctor?.hospital?.name || "Hospital"}</p>
                <span className={`patient-status status-${nextAppointment.status}`}>{nextAppointment.status.replaceAll("-", " ")}</span>
              </div>
              {nextAppointment.status === "confirmed" && nextAppointment.paymentStatus !== "paid" && <div className="patient-visit-fee"><small>Consultation fee</small><strong>{money(nextAppointment.amount)}</strong></div>}
            </article>
          ) : <div className="patient-empty-card"><span className="patient-empty-icon">♡</span><strong>No upcoming visits</strong><p>When you book a visit, its details and status will appear here.</p><Link className="button button-primary button-small" to="/doctors">Find a doctor</Link></div>}
        </section>

        <section className="patient-panel quick-care-panel">
          <div className="patient-panel-heading"><div><span className="patient-eyebrow">GET STARTED</span><h2>Quick care</h2></div></div>
          <div className="patient-quick-actions">
            <Link to="/doctors"><span className="quick-care-icon doctor">✚</span><span><strong>Book a visit</strong><small>Browse verified clinicians</small></span><i aria-hidden="true">→</i></Link>
            <Link to="/hospitals"><span className="quick-care-icon hospital">⌂</span><span><strong>Find a hospital</strong><small>Explore care locations</small></span><i aria-hidden="true">→</i></Link>
            <Link to="/patient/quick-book"><span className="quick-care-icon hospital">+</span><span><strong>Quick bed booking</strong><small>Check availability and request admission</small></span><i aria-hidden="true">→</i></Link>
            <Link to="/patient/bookings"><span className="quick-care-icon doctor">◷</span><span><strong>My admission requests</strong><small>Track hospital review and status</small></span><i aria-hidden="true">→</i></Link>
            <Link to="/emergency"><span className="quick-care-icon emergency">!</span><span><strong>Urgent assistance</strong><small>Emergency contacts and help</small></span><i aria-hidden="true">→</i></Link>
          </div>
        </section>

        <section className="patient-panel patient-records-preview">
          <div className="patient-panel-heading">
            <div><span className="patient-eyebrow">YOUR CARE TEAM</span><h2>Recent records</h2></div>
            <Link to="/medical-records" className="patient-panel-link">View records <span aria-hidden="true">→</span></Link>
          </div>
          {loading ? <div className="patient-skeleton-list"><i /><i /><i /></div> : recentRecords.length ? (
            <div className="patient-record-preview-list">
              {recentRecords.map((record) => <Link to={record.recordType === "prescription" ? "/prescriptions" : "/medical-records"} className="patient-record-preview" key={record.id}>
                <span className={`patient-record-icon record-${record.recordType}`}>{record.recordType === "prescription" ? "℞" : "▤"}</span>
                <span><strong>{record.title}</strong><small>{record.recordType.replaceAll("-", " ")} · {new Date(record.createdAt).toLocaleDateString()}</small></span>
                <span aria-hidden="true">→</span>
              </Link>)}
            </div>
          ) : <div className="patient-inline-empty"><strong>No records shared yet</strong><p>Records added by your care team will appear here.</p></div>}
        </section>

        <section className="patient-panel patient-hospital-preview">
          <div className="patient-panel-heading">
            <div><span className="patient-eyebrow">CARE LOCATIONS</span><h2>Hospitals & clinics</h2></div>
            <Link to="/hospitals" className="patient-panel-link">Explore all <span aria-hidden="true">→</span></Link>
          </div>
          {loading ? <div className="patient-skeleton-list"><i /><i /></div> : hospitals.length ? hospitals.slice(0, 3).map((hospital) => (
            <div className="patient-hospital-row" key={hospital._id}>
              <span className="patient-hospital-symbol">+</span>
              <span><strong>{hospital.name}</strong><small>{hospital.address?.city || "Care location"}{hospital.hasEmergencyDepartment ? " · Emergency department" : ""}</small></span>
              <Link to="/hospitals" aria-label={`View ${hospital.name}`}>↗</Link>
            </div>
          )) : <div className="patient-inline-empty"><strong>Hospital directory unavailable</strong><p>Check back later or contact support.</p></div>}
        </section>
      </div>

      <section className="patient-safety-note"><span aria-hidden="true">i</span><p>This portal helps you manage care information; it does not provide a diagnosis. If you may be facing an emergency, contact local emergency services immediately.</p><Link to="/emergency">Emergency help</Link></section>
    </div>
  );
}

import { useEffect, useMemo, useState } from "react";
import { api, formatDate, hospitalDate } from "../lib/api";
import { useApp } from "../Context/AppContext";

const initialHospital = { name: "", phone: "", city: "" };

export default function StaffDashboard() {
  const { user } = useApp();
  const isAdmin = user?.role === "admin";
  const [analytics, setAnalytics] = useState(null);
  const [appointments, setAppointments] = useState([]);
  const [doctor, setDoctor] = useState(null);
  const [hospitals, setHospitals] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [hospitalForm, setHospitalForm] = useState(initialHospital);
  const [departmentForm, setDepartmentForm] = useState({ name: "", hospital: "" });
  const [doctorForm, setDoctorForm] = useState({ name: "", speciality: "", fees: "", hospital: "", email: "", password: "" });
  const [availabilityDate, setAvailabilityDate] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);

  const refresh = async () => {
    setError("");
    try {
      const { appointments: upcoming } = await api("/appointments/me");
      setAppointments(upcoming || []);
      if (isAdmin) {
        const [stats, hospitalData, departmentData, doctorData] = await Promise.all([
          api("/admin/analytics"), api("/hospitals"), api("/departments"), api("/admin/doctors"),
        ]);
        setAnalytics(stats);
        setHospitals(hospitalData.hospitals || []);
        setDepartments(departmentData.departments || []);
        setDoctors(doctorData.doctors || []);
      } else {
        const result = await api("/doctors/me");
        setDoctor(result.doctor);
      }
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { refresh(); }, []);

  const chartBars = useMemo(() => (analytics?.demand?.daily || []).slice(-14), [analytics]);

  const createHospital = async (event) => {
    event.preventDefault();
    setError("");
    try {
      await api("/admin/hospitals", { method: "POST", body: JSON.stringify({ name: hospitalForm.name, phone: hospitalForm.phone, address: { city: hospitalForm.city } }) });
      setHospitalForm(initialHospital);
      setNotice("Hospital added.");
      await refresh();
    } catch (requestError) { setError(requestError.message); }
  };

  const createDepartment = async (event) => {
    event.preventDefault();
    setError("");
    try {
      await api("/admin/departments", { method: "POST", body: JSON.stringify(departmentForm) });
      setDepartmentForm({ name: "", hospital: "" });
      setNotice("Department added.");
      await refresh();
    } catch (requestError) { setError(requestError.message); }
  };

  const createDoctor = async (event) => {
    event.preventDefault();
    setError("");
    try {
      const { fees, email, password, department, ...fields } = doctorForm;
      const payload = {
        ...fields,
        fees: Number(fees),
        ...(department ? { department } : {}),
        ...(email && password ? { email, password } : {}),
      };
      await api("/admin/doctors", { method: "POST", body: JSON.stringify(payload) });
      setDoctorForm({ name: "", speciality: "", fees: "", hospital: "", email: "", password: "" });
      setNotice("Doctor profile added.");
      await refresh();
    } catch (requestError) { setError(requestError.message); }
  };

  const toggleDoctor = async (item) => {
    setError("");
    try {
      await api(`/admin/doctors/${item._id}`, { method: "PATCH", body: JSON.stringify({ isActive: !item.isActive }) });
      setNotice(`Dr. ${item.name.replace(/^Dr\.\s*/, "")} is now ${item.isActive ? "hidden from" : "visible in"} the directory.`);
      await refresh();
    } catch (requestError) { setError(requestError.message); }
  };

  const completeAppointment = async (appointmentId) => {
    setError("");
    try {
      await api(`/appointments/${appointmentId}/complete`, { method: "PATCH" });
      setNotice("Appointment marked complete.");
      await refresh();
    } catch (requestError) { setError(requestError.message); }
  };

  const setAvailability = async (event) => {
    event.preventDefault();
    setError("");
    try {
      await api(`/doctors/${doctor._id}/availability`, { method: "POST", body: JSON.stringify({ date: availabilityDate, slots: ["09:00", "10:00", "11:00", "13:00", "14:00", "15:00"] }) });
      setNotice("Availability saved for this date.");
    } catch (requestError) { setError(requestError.message); }
  };

  if (loading) return <div className="loading-line page-loading">Preparing your dashboard…</div>;
  return (
    <div className="staff-page">
      <div className="page-intro"><span className="eyebrow">{isAdmin ? "HOSPITAL OPERATIONS" : "CLINICIAN PORTAL"}</span><h1>{isAdmin ? "Admin dashboard" : `Welcome, ${doctor?.name || user?.name}`}</h1><p>{isAdmin ? "A clear view of appointments, care teams, and patient demand." : "Review your schedule and manage your appointment availability."}</p></div>
      {error && <div className="inline-error error-banner" role="alert">{error}</div>}
      {notice && <div className="success-banner" role="status"><span>✓</span>{notice}<button onClick={() => setNotice("")} aria-label="Dismiss">×</button></div>}
      {isAdmin ? (
        <>
          <div className="staff-metrics">
            {[["Patients", analytics?.metrics.totalPatients, "▧"], ["Active doctors", analytics?.metrics.totalDoctors, "✚"], ["Upcoming visits", analytics?.metrics.upcomingAppointments, "▣"], ["Completed visits", analytics?.metrics.completedAppointments, "✓"], ["Revenue (INR)", `₹${analytics?.metrics.revenue?.toLocaleString("en-IN") ?? "—"}`, "₹"]].map(([label, value, icon]) => <div className="metric-card" key={label}><span>{icon}</span><small>{label}</small><strong>{value ?? "—"}</strong></div>)}
          </div>
          <section className="staff-card demand-card"><div className="staff-section-heading"><div><h2>Appointment demand</h2><p>Daily visits over the last 30 days · forecast {analytics?.demand.forecastNext30Days ?? 0} next month</p></div><span className="eyebrow">30 DAY VIEW</span></div><div className="bar-chart" aria-label="Daily appointment volume chart">{chartBars.map((item) => <div className="bar-column" key={item._id} title={`${item._id}: ${item.appointments} appointments`}><span style={{ height: `${Math.max(7, item.appointments / Math.max(1, ...chartBars.map((bar) => bar.appointments)) * 100)}%` }} /><small>{item._id.slice(8)}</small></div>)}</div><div className="specialty-demand">{(analytics?.demand.specialties || []).map((item) => <span key={item._id}>{item._id}<b>{item.appointments}</b></span>)}</div></section>
          <section className="staff-card"><div className="staff-section-heading"><div><h2>Recent appointments</h2><p>Latest activity across the hospital.</p></div><span className="appointment-count">{appointments.length} records</span></div>{appointments.slice(0, 6).map((item) => <div className="staff-row" key={item._id}><span className="staff-row-icon">▣</span><span><strong>{item.patient?.user?.name || "Patient"} · {item.doctor?.name || "Doctor"}</strong><small>{item.doctor?.speciality || "Care visit"}</small></span><span className="staff-row-date">{formatDate(item.date)} · {item.slot}</span><span className={`status-pill status-${item.status}`}>{item.status}</span>{["pending", "confirmed"].includes(item.status) && <button className="subtle-button" onClick={() => completeAppointment(item._id)}>Complete</button>}</div>)}{!appointments.length && <p className="muted-copy">No appointments have been booked yet.</p>}</section>
          <div className="management-grid">
            <section className="staff-card"><div className="staff-section-heading"><div><h2>Hospital & department</h2><p>Keep care locations and services up to date.</p></div></div><form className="manage-form" onSubmit={createHospital}><strong>Add a hospital</strong><input placeholder="Hospital name" value={hospitalForm.name} onChange={(event) => setHospitalForm({ ...hospitalForm, name: event.target.value })} required /><div className="manage-form-row"><input placeholder="City" value={hospitalForm.city} onChange={(event) => setHospitalForm({ ...hospitalForm, city: event.target.value })} /><input placeholder="Phone" value={hospitalForm.phone} onChange={(event) => setHospitalForm({ ...hospitalForm, phone: event.target.value })} /></div><button className="button button-primary button-small">Add hospital</button></form><form className="manage-form" onSubmit={createDepartment}><strong>Add a department</strong><input placeholder="Department name" value={departmentForm.name} onChange={(event) => setDepartmentForm({ ...departmentForm, name: event.target.value })} required /><select value={departmentForm.hospital} onChange={(event) => setDepartmentForm({ ...departmentForm, hospital: event.target.value })} required><option value="">Select a hospital</option>{hospitals.map((item) => <option value={item._id} key={item._id}>{item.name}</option>)}</select><button className="button button-outline button-small">Add department</button></form></section>
            <section className="staff-card"><div className="staff-section-heading"><div><h2>Doctor directory</h2><p>Manage clinician profiles and sign-in accounts.</p></div><span className="appointment-count">{doctors.length} doctors</span></div><form className="manage-form" onSubmit={createDoctor}><strong>Add a doctor</strong><div className="manage-form-row"><input placeholder="Doctor name" value={doctorForm.name} onChange={(event) => setDoctorForm({ ...doctorForm, name: event.target.value })} required /><input placeholder="Specialty" value={doctorForm.speciality} onChange={(event) => setDoctorForm({ ...doctorForm, speciality: event.target.value })} required /></div><div className="manage-form-row"><input type="number" placeholder="Fee (INR)" value={doctorForm.fees} onChange={(event) => setDoctorForm({ ...doctorForm, fees: event.target.value })} min="0" required /><select value={doctorForm.hospital} onChange={(event) => setDoctorForm({ ...doctorForm, hospital: event.target.value })} required><option value="">Select hospital</option>{hospitals.map((item) => <option key={item._id} value={item._id}>{item.name}</option>)}</select></div><select value={doctorForm.department} onChange={(event) => setDoctorForm({ ...doctorForm, department: event.target.value })}><option value="">Select department (optional)</option>{departments.map((item) => <option key={item._id} value={item._id}>{item.name}</option>)}</select><div className="manage-form-row"><input type="email" placeholder="Doctor login email" value={doctorForm.email} onChange={(event) => setDoctorForm({ ...doctorForm, email: event.target.value })} /><input type="password" placeholder="Temporary password (12+ chars)" value={doctorForm.password} onChange={(event) => setDoctorForm({ ...doctorForm, password: event.target.value })} minLength="12" /></div><button className="button button-primary button-small">Add doctor</button></form><div className="doctor-manage-list">{doctors.slice(0, 8).map((item) => <div className="staff-row" key={item._id}><span><strong>{item.name}</strong><small>{item.speciality}</small></span><button className="subtle-button" onClick={() => toggleDoctor(item)}>{item.isActive ? "Deactivate" : "Activate"}</button></div>)}</div></section>
          </div>
        </>
      ) : (
        <>
          <div className="staff-metrics clinician-metrics"><div className="metric-card"><span>▣</span><small>Appointments</small><strong>{appointments.filter((item) => ["confirmed", "pending"].includes(item.status)).length}</strong></div><div className="metric-card"><span>✓</span><small>Completed visits</small><strong>{appointments.filter((item) => item.status === "completed").length}</strong></div><div className="metric-card"><span>★</span><small>Patient rating</small><strong>{doctor?.rating || "—"}</strong></div></div>
          <section className="staff-card"><div className="staff-section-heading"><div><h2>Your appointments</h2><p>Upcoming visits scheduled with you.</p></div></div>{appointments.map((item) => <div className="staff-row" key={item._id}><span className="staff-row-icon">◷</span><span><strong>{item.patient?.user?.name || "Patient"} · {item.slot} · {formatDate(item.date)}</strong><small>{item.visitType || "In-person"} · {item.status}</small></span><span className={`status-pill status-${item.status}`}>{item.status}</span>{["pending", "confirmed"].includes(item.status) && <button className="subtle-button" onClick={() => completeAppointment(item._id)}>Complete</button>}</div>)}{!appointments.length && <p className="muted-copy">No appointments are scheduled yet.</p>}</section>
          <section className="staff-card availability-card"><div className="staff-section-heading"><div><h2>Set availability</h2><p>Offer six appointment times on a date you choose.</p></div></div><form className="availability-form" onSubmit={setAvailability}><input type="date" min={hospitalDate(1, doctor?.hospital?.timeZone)} value={availabilityDate} onChange={(event) => setAvailabilityDate(event.target.value)} required /><button className="button button-primary">Publish availability <span>→</span></button></form><p className="muted-copy">Times are offered at 09:00, 10:00, 11:00, 13:00, 14:00 and 15:00. Existing booked dates cannot be overwritten.</p></section>
        </>
      )}
    </div>
  );
}

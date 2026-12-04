import { useEffect, useMemo, useState } from "react";
import { api, formatDate, hospitalDate } from "../lib/api";
import { useApp } from "../Context/AppContext";

const initialHospital = { name: "", phone: "", city: "" };
const emptyContactForm = {
  phone: "", emergencyPhone: "", email: "", workingHours: "",
  line1: "", line2: "", city: "", region: "", postalCode: "", country: "",
  facebook: "", instagram: "", linkedin: "", contactDetailsVerified: false,
};

export default function StaffDashboard() {
  const { user } = useApp();
  const isAdmin = ["admin", "super_admin", "hospital_admin", "receptionist"].includes(user?.role);
  const [analytics, setAnalytics] = useState(null);
  const [appointments, setAppointments] = useState([]);
  const [doctor, setDoctor] = useState(null);
  const [hospitals, setHospitals] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [specializations, setSpecializations] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [users, setUsers] = useState([]);
  const [newsletterSubscriptions, setNewsletterSubscriptions] = useState([]);
  const [hospitalForm, setHospitalForm] = useState(initialHospital);
  const [contactHospitalId, setContactHospitalId] = useState("");
  const [contactForm, setContactForm] = useState(emptyContactForm);
  const [departmentForm, setDepartmentForm] = useState({ name: "", hospital: "" });
  const [specializationForm, setSpecializationForm] = useState({ name: "", description: "" });
  const [doctorForm, setDoctorForm] = useState({ name: "", speciality: "", fees: "", hospital: "", email: "", password: "" });
  const [availabilityDate, setAvailabilityDate] = useState("");
  const [availabilitySlots, setAvailabilitySlots] = useState(["09:00", "10:00", "11:00", "13:00", "14:00", "15:00"]);
  const [userQuery, setUserQuery] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);

  const refresh = async () => {
    setError("");
    try {
      const { appointments: upcoming } = await api("/appointments/me");
      setAppointments(upcoming || []);
      if (isAdmin) {
        const [stats, hospitalData, departmentData, doctorData, userData, specializationData, newsletterData] = await Promise.all([
          api("/admin/analytics"), api("/admin/hospitals"), api("/departments"), api("/admin/doctors"), api("/admin/users"), api("/admin/specializations"), api("/admin/newsletter"),
        ]);
        setAnalytics(stats);
        setHospitals(hospitalData.hospitals || []);
        setDepartments(departmentData.departments || []);
        setDoctors(doctorData.doctors || []);
        setUsers(userData.users || []);
        setSpecializations(specializationData.specializations || []);
        setNewsletterSubscriptions(newsletterData.subscriptions || []);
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

  const setDoctorApproval = async (doctorId, status) => {
    setError("");
    try {
      await api(`/admin/doctors/${doctorId}/approval`, { method: "PATCH", body: JSON.stringify({ status }) });
      setNotice(status === "approved" ? "Doctor registration approved." : "Doctor registration rejected.");
      await refresh();
    } catch (requestError) { setError(requestError.message); }
  };

  const setAccountStatus = async (item) => {
    setError("");
    try {
      await api(`/admin/users/${item._id}/status`, { method: "PATCH", body: JSON.stringify({ isActive: !item.isActive }) });
      setNotice(`${item.name}'s account is now ${item.isActive ? "deactivated" : "active"}.`);
      await refresh();
    } catch (requestError) { setError(requestError.message); }
  };

  const updateAppointmentStatus = async (appointmentId, status) => {
    setError("");
    try {
      await api(`/appointments/${appointmentId}/status`, { method: "PATCH", body: JSON.stringify({ status }) });
      setNotice(status === "confirmed" ? "Appointment accepted." : "Appointment declined and time released.");
      await refresh();
    } catch (requestError) { setError(requestError.message); }
  };

  useEffect(() => { refresh(); }, []);

  const chartBars = useMemo(() => (analytics?.demand?.daily || []).slice(-14), [analytics]);
  const visibleUsers = users.filter((item) => `${item.name} ${item.email} ${item.role}`.toLowerCase().includes(userQuery.trim().toLowerCase()));
  const visibleDoctors = [...doctors.filter((item) => item.approvalStatus === "pending"), ...doctors.filter((item) => item.approvalStatus !== "pending").slice(0, 8)];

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

  const selectContactHospital = (hospitalId) => {
    setContactHospitalId(hospitalId);
    const hospital = hospitals.find((item) => item._id === hospitalId);
    if (!hospital) {
      setContactForm(emptyContactForm);
      return;
    }
    setContactForm({
      phone: hospital.phone || "",
      emergencyPhone: hospital.emergencyPhone || "",
      email: hospital.email || "",
      workingHours: hospital.workingHours || "",
      line1: hospital.address?.line1 || "",
      line2: hospital.address?.line2 || "",
      city: hospital.address?.city || "",
      region: hospital.address?.region || "",
      postalCode: hospital.address?.postalCode || "",
      country: hospital.address?.country || "",
      facebook: hospital.socialLinks?.facebook || "",
      instagram: hospital.socialLinks?.instagram || "",
      linkedin: hospital.socialLinks?.linkedin || "",
      contactDetailsVerified: Boolean(hospital.contactDetailsVerified),
    });
  };

  const updateHospitalContact = async (event) => {
    event.preventDefault();
    if (!contactHospitalId) return;
    setError("");
    try {
      const { hospital } = await api(`/admin/hospitals/${contactHospitalId}`, {
        method: "PATCH",
        body: JSON.stringify({
          phone: contactForm.phone,
          emergencyPhone: contactForm.emergencyPhone,
          email: contactForm.email,
          workingHours: contactForm.workingHours,
          address: {
            line1: contactForm.line1,
            line2: contactForm.line2,
            city: contactForm.city,
            region: contactForm.region,
            postalCode: contactForm.postalCode,
            country: contactForm.country,
          },
          socialLinks: {
            facebook: contactForm.facebook,
            instagram: contactForm.instagram,
            linkedin: contactForm.linkedin,
          },
          contactDetailsVerified: contactForm.contactDetailsVerified,
        }),
      });
      setHospitals((current) => current.map((item) => item._id === hospital._id ? hospital : item));
      setNotice(contactForm.contactDetailsVerified ? "Verified hospital contact details published." : "Hospital contact settings saved and hidden from public pages.");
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

  const createSpecialization = async (event) => {
    event.preventDefault();
    setError("");
    try {
      await api("/admin/specializations", { method: "POST", body: JSON.stringify(specializationForm) });
      setSpecializationForm({ name: "", description: "" });
      setNotice("Specialization added.");
      await refresh();
    } catch (requestError) { setError(requestError.message); }
  };

  const toggleSpecialization = async (item) => {
    setError("");
    try {
      await api(`/admin/specializations/${item._id}`, { method: "PATCH", body: JSON.stringify({ isActive: !item.isActive }) });
      setNotice(`${item.name} is now ${item.isActive ? "inactive" : "active"}.`);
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
    if (!availabilitySlots.length) {
      setError("Choose at least one time slot.");
      return;
    }
    try {
      await api(`/doctors/${doctor._id}/availability`, { method: "POST", body: JSON.stringify({ date: availabilityDate, slots: availabilitySlots }) });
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
            {[["Patients", analytics?.metrics.totalPatients, "▧"], ["Active doctors", analytics?.metrics.totalDoctors, "✚"], ["Total appointments", analytics?.metrics.totalAppointments, "▣"], ["Pending appointments", analytics?.metrics.pendingAppointments, "◷"], ["Doctor reviews", analytics?.metrics.pendingDoctorApprovals, "✓"], ["Revenue (INR)", `₹${analytics?.metrics.revenue?.toLocaleString("en-IN") ?? "—"}`, "₹"]].map(([label, value, icon]) => <div className="metric-card" key={label}><span>{icon}</span><small>{label}</small><strong>{value ?? "—"}</strong></div>)}
          </div>
          <section className="staff-card demand-card"><div className="staff-section-heading"><div><h2>Appointment demand</h2><p>Daily visits over the last 30 days · forecast {analytics?.demand.forecastNext30Days ?? 0} next month</p></div><span className="eyebrow">30 DAY VIEW</span></div><div className="bar-chart" aria-label="Daily appointment volume chart">{chartBars.map((item) => <div className="bar-column" key={item._id} title={`${item._id}: ${item.appointments} appointments`}><span style={{ height: `${Math.max(7, item.appointments / Math.max(1, ...chartBars.map((bar) => bar.appointments)) * 100)}%` }} /><small>{item._id.slice(8)}</small></div>)}</div><div className="specialty-demand">{(analytics?.demand.specialties || []).map((item) => <span key={item._id}>{item._id}<b>{item.appointments}</b></span>)}</div></section>
          <section className="staff-card"><div className="staff-section-heading"><div><h2>Recent appointments</h2><p>Latest activity across the hospital.</p></div><span className="appointment-count">{appointments.length} records</span></div>{appointments.slice(0, 6).map((item) => <div className="staff-row" key={item._id}><span className="staff-row-icon">▣</span><span><strong>{item.patient?.user?.name || "Patient"} · {item.doctor?.name || "Doctor"}</strong><small>{item.patient?.phone || item.patient?.user?.phone || "Patient"} · {item.doctor?.speciality || "Care visit"}</small></span><span className="staff-row-date">{formatDate(item.date)} · {item.slot}</span><span className={`status-pill status-${item.status}`}>{item.status}</span>{item.status === "pending" && <><button className="subtle-button" onClick={() => updateAppointmentStatus(item._id, "confirmed")}>Accept</button><button className="subtle-button" onClick={() => updateAppointmentStatus(item._id, "rejected")}>Reject</button></>}{item.status === "confirmed" && <button className="subtle-button" onClick={() => completeAppointment(item._id)}>Complete</button>}</div>)}{!appointments.length && <p className="muted-copy">No appointments have been booked yet.</p>}</section>
          <div className="management-grid">
            <section className="staff-card"><div className="staff-section-heading"><div><h2>Hospital, departments & specialties</h2><p>Keep care locations and service categories up to date.</p></div></div><form className="manage-form" onSubmit={createHospital}><strong>Add a hospital</strong><input placeholder="Hospital name" value={hospitalForm.name} onChange={(event) => setHospitalForm({ ...hospitalForm, name: event.target.value })} required /><div className="manage-form-row"><input placeholder="City" value={hospitalForm.city} onChange={(event) => setHospitalForm({ ...hospitalForm, city: event.target.value })} /><input placeholder="Phone" value={hospitalForm.phone} onChange={(event) => setHospitalForm({ ...hospitalForm, phone: event.target.value })} /></div><button className="button button-primary button-small">Add hospital</button></form><form className="manage-form" onSubmit={createDepartment}><strong>Add a hospital department</strong><input placeholder="Department name" value={departmentForm.name} onChange={(event) => setDepartmentForm({ ...departmentForm, name: event.target.value })} required /><select value={departmentForm.hospital} onChange={(event) => setDepartmentForm({ ...departmentForm, hospital: event.target.value })} required><option value="">Select a hospital</option>{hospitals.map((item) => <option value={item._id} key={item._id}>{item.name}</option>)}</select><button className="button button-outline button-small">Add department</button></form><form className="manage-form" onSubmit={createSpecialization}><strong>Add a specialization</strong><input placeholder="Specialization name" value={specializationForm.name} onChange={(event) => setSpecializationForm({ ...specializationForm, name: event.target.value })} minLength="2" maxLength="100" required /><input placeholder="Description (optional)" value={specializationForm.description} onChange={(event) => setSpecializationForm({ ...specializationForm, description: event.target.value })} maxLength="1000" /><button className="button button-outline button-small">Add specialization</button></form><div className="doctor-manage-list">{specializations.map((item) => <div className="staff-row" key={item._id}><span><strong>{item.name}</strong><small>{item.description || "Care specialty"}</small></span><button className="subtle-button" onClick={() => toggleSpecialization(item)}>{item.isActive ? "Deactivate" : "Activate"}</button></div>)}</div></section>
            <section className="staff-card"><div className="staff-section-heading"><div><h2>Doctor directory</h2><p>Manage clinician profiles and sign-in accounts.</p></div><span className="appointment-count">{doctors.length} doctors</span></div><form className="manage-form" onSubmit={createDoctor}><strong>Add a doctor</strong><div className="manage-form-row"><input placeholder="Doctor name" value={doctorForm.name} onChange={(event) => setDoctorForm({ ...doctorForm, name: event.target.value })} required /><input placeholder="Specialty" value={doctorForm.speciality} onChange={(event) => setDoctorForm({ ...doctorForm, speciality: event.target.value })} required /></div><div className="manage-form-row"><input type="number" placeholder="Fee (INR)" value={doctorForm.fees} onChange={(event) => setDoctorForm({ ...doctorForm, fees: event.target.value })} min="0" required /><select value={doctorForm.hospital} onChange={(event) => setDoctorForm({ ...doctorForm, hospital: event.target.value })} required><option value="">Select hospital</option>{hospitals.map((item) => <option key={item._id} value={item._id}>{item.name}</option>)}</select></div><select value={doctorForm.department} onChange={(event) => setDoctorForm({ ...doctorForm, department: event.target.value })}><option value="">Select department (optional)</option>{departments.map((item) => <option key={item._id} value={item._id}>{item.name}</option>)}</select><div className="manage-form-row"><input type="email" placeholder="Doctor login email" value={doctorForm.email} onChange={(event) => setDoctorForm({ ...doctorForm, email: event.target.value })} /><input type="password" placeholder="Temporary password (12+ chars)" value={doctorForm.password} onChange={(event) => setDoctorForm({ ...doctorForm, password: event.target.value })} minLength="12" /></div><button className="button button-primary button-small">Add doctor</button></form><div className="doctor-manage-list">{visibleDoctors.map((item) => <div className="staff-row" key={item._id}><span><strong>{item.name}</strong><small>{item.speciality} · <span className={`status-pill status-${item.approvalStatus || "approved"}`}>{item.approvalStatus || "approved"}</span>{item.licenseNumber && ` · License ${item.licenseNumber}`}</small></span>{item.approvalStatus === "pending" ? <><button className="subtle-button" onClick={() => setDoctorApproval(item._id, "approved")}>Approve</button><button className="subtle-button" onClick={() => setDoctorApproval(item._id, "rejected")}>Reject</button></> : item.approvalStatus === "rejected" ? <button className="subtle-button" onClick={() => setDoctorApproval(item._id, "approved")}>Approve</button> : <button className="subtle-button" onClick={() => toggleDoctor(item)}>{item.isActive ? "Deactivate" : "Activate"}</button>}</div>)}</div></section>
          </div>
          <section className="staff-card public-contact-settings">
            <div className="staff-section-heading"><div><h2>Public hospital contact</h2><p>Only publish contact information you have verified with the hospital.</p></div></div>
            <label className="manage-form">Hospital
              <select value={contactHospitalId} onChange={(event) => selectContactHospital(event.target.value)}>
                <option value="">Select a hospital to edit</option>
                {hospitals.map((item) => <option key={item._id} value={item._id}>{item.name}</option>)}
              </select>
            </label>
            {contactHospitalId && <form className="manage-form contact-settings-form" onSubmit={updateHospitalContact}>
              <strong>Contact details</strong>
              <div className="manage-form-row">
                <label>Phone<input type="tel" maxLength="30" value={contactForm.phone} onChange={(event) => setContactForm({ ...contactForm, phone: event.target.value })} /></label>
                <label>Emergency phone<input type="tel" maxLength="30" value={contactForm.emergencyPhone} onChange={(event) => setContactForm({ ...contactForm, emergencyPhone: event.target.value })} /></label>
                <label>Email<input type="email" maxLength="254" value={contactForm.email} onChange={(event) => setContactForm({ ...contactForm, email: event.target.value })} /></label>
                <label>Working hours<input maxLength="200" value={contactForm.workingHours} onChange={(event) => setContactForm({ ...contactForm, workingHours: event.target.value })} placeholder="e.g. Monday–Friday, 9am–5pm" /></label>
              </div>
              <strong>Address</strong>
              <div className="manage-form-row">
                <label>Address line 1<input maxLength="120" value={contactForm.line1} onChange={(event) => setContactForm({ ...contactForm, line1: event.target.value })} /></label>
                <label>Address line 2<input maxLength="120" value={contactForm.line2} onChange={(event) => setContactForm({ ...contactForm, line2: event.target.value })} /></label>
                <label>City<input maxLength="80" value={contactForm.city} onChange={(event) => setContactForm({ ...contactForm, city: event.target.value })} /></label>
                <label>Region<input maxLength="80" value={contactForm.region} onChange={(event) => setContactForm({ ...contactForm, region: event.target.value })} /></label>
                <label>Postal code<input maxLength="20" value={contactForm.postalCode} onChange={(event) => setContactForm({ ...contactForm, postalCode: event.target.value })} /></label>
                <label>Country<input maxLength="80" value={contactForm.country} onChange={(event) => setContactForm({ ...contactForm, country: event.target.value })} /></label>
              </div>
              <strong>Social media links (HTTPS)</strong>
              <div className="manage-form-row">
                <label>Facebook URL<input type="url" value={contactForm.facebook} onChange={(event) => setContactForm({ ...contactForm, facebook: event.target.value })} placeholder="https://" /></label>
                <label>Instagram URL<input type="url" value={contactForm.instagram} onChange={(event) => setContactForm({ ...contactForm, instagram: event.target.value })} placeholder="https://" /></label>
                <label>LinkedIn URL<input type="url" value={contactForm.linkedin} onChange={(event) => setContactForm({ ...contactForm, linkedin: event.target.value })} placeholder="https://" /></label>
              </div>
              <label className="contact-verification-toggle"><input type="checkbox" checked={contactForm.contactDetailsVerified} onChange={(event) => setContactForm({ ...contactForm, contactDetailsVerified: event.target.checked })} /><span>Publish these verified details on public contact pages and the footer</span></label>
              <button className="button button-primary button-small">Save contact settings</button>
            </form>}
          </section>
          <section className="staff-card account-management"><div className="staff-section-heading"><div><h2>Patient & account management</h2><p>Deactivate accounts to revoke access without deleting audit history.</p></div><span className="appointment-count">{users.length} accounts</span></div><label className="directory-search account-search"><span aria-hidden="true">⌕</span><input value={userQuery} onChange={(event) => setUserQuery(event.target.value)} placeholder="Search name, email or role" aria-label="Search accounts" /></label>{visibleUsers.map((item) => <div className="staff-row" key={item._id}><span><strong>{item.name}</strong><small>{item.email}</small></span><span className="status-pill">{item.role}</span><span className={`status-pill ${item.isActive ? "status-confirmed" : "status-rejected"}`}>{item.isActive ? "active" : "inactive"}</span><button className="subtle-button" disabled={item._id === user?.id} onClick={() => setAccountStatus(item)}>{item.isActive ? "Deactivate" : "Reactivate"}</button></div>)}{!visibleUsers.length && <p className="muted-copy">No accounts match your search.</p>}</section>
          <section className="staff-card newsletter-admin-card">
            <div className="staff-section-heading"><div><h2>Newsletter subscriptions</h2><p>Stored signup addresses for the hospital team. No email delivery provider is connected.</p></div><span className="appointment-count">{newsletterSubscriptions.length} subscriptions</span></div>
            {newsletterSubscriptions.map((item) => <div className="staff-row" key={item._id}><span><strong>{item.email}</strong><small>Consented {item.consentAt ? new Date(item.consentAt).toLocaleDateString() : "—"}</small></span><span className="status-pill status-confirmed">{item.status}</span></div>)}
            {!newsletterSubscriptions.length && <p className="muted-copy">No newsletter subscriptions yet.</p>}
          </section>
        </>
      ) : (
        <>
          {doctor?.approvalStatus && doctor.approvalStatus !== "approved" ? <section className="staff-card doctor-review-state"><span className="eyebrow">REGISTRATION REVIEW</span><h2>{doctor.approvalStatus === "pending" ? "Your application is being reviewed" : "Your application was not approved"}</h2><p>{doctor.approvalStatus === "pending" ? "The hospital team will verify your credentials. You’ll be able to publish availability and manage appointments after approval." : "Please contact the hospital administrator for more information or to update your application."}</p><span className={`status-pill status-${doctor.approvalStatus}`}>{doctor.approvalStatus}</span><a className="button button-outline button-small" href="/profile">Review your profile</a></section> : <>
          <div className="staff-metrics clinician-metrics"><div className="metric-card"><span>▣</span><small>Appointments</small><strong>{appointments.filter((item) => ["confirmed", "pending"].includes(item.status)).length}</strong></div><div className="metric-card"><span>✓</span><small>Completed visits</small><strong>{appointments.filter((item) => item.status === "completed").length}</strong></div><div className="metric-card"><span>★</span><small>Patient rating</small><strong>{doctor?.rating || "—"}</strong></div></div>
          <section className="staff-card"><div className="staff-section-heading"><div><h2>Your appointments</h2><p>Review and manage visit requests from your patients.</p></div></div>{appointments.map((item) => <div className="staff-row" key={item._id}><span className="staff-row-icon">◷</span><span><strong>{item.patient?.user?.name || "Patient"} · {item.slot} · {formatDate(item.date)}</strong><small>{item.patient?.phone || item.patient?.user?.phone || "No phone on file"} · Age {item.patient?.age ?? "—"} · {item.patient?.gender || "—"} · {item.visitType || "In-person"}</small></span><span className={`status-pill status-${item.status}`}>{item.status}</span>{item.status === "pending" && <><button className="subtle-button" onClick={() => updateAppointmentStatus(item._id, "confirmed")}>Accept</button><button className="subtle-button" onClick={() => updateAppointmentStatus(item._id, "rejected")}>Reject</button></>}{item.status === "confirmed" && <button className="subtle-button" onClick={() => completeAppointment(item._id)}>Complete</button>}</div>)}{!appointments.length && <p className="muted-copy">No appointments are scheduled yet.</p>}</section>
          <section className="staff-card availability-card"><div className="staff-section-heading"><div><h2>Set availability</h2><p>Choose the date and appointment times you want to offer.</p></div></div><form className="availability-form" onSubmit={setAvailability}><input type="date" min={hospitalDate(1, doctor?.hospital?.timeZone)} value={availabilityDate} onChange={(event) => setAvailabilityDate(event.target.value)} required /><button className="button button-primary">Publish availability <span>→</span></button></form><div className="availability-slots" role="group" aria-label="Choose available times">{["09:00", "10:00", "11:00", "12:00", "13:00", "14:00", "15:00", "16:00"].map((time) => <label key={time}><input type="checkbox" checked={availabilitySlots.includes(time)} onChange={() => setAvailabilitySlots((current) => current.includes(time) ? current.filter((slot) => slot !== time) : [...current, time].sort())} /><span>{time}</span></label>)}</div><p className="muted-copy">Times use the hospital’s local time. Existing booked dates cannot be overwritten.</p></section>
          </>}
        </>
      )}
    </div>
  );
}

import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api/client";
import SmartHospitalOverviewWidget from "../Components/SmartHospitalOverviewWidget";
import SmartAssignmentPanel from "../Components/SmartAssignmentPanel";

const pageSize = 10;

const pageCopy = {
  overview: "A clear overview of your hospital’s care teams and daily activity.",
  appointments: "Appointments and status updates for your assigned hospital only.",
  patients: "Patient profiles linked to appointments at your assigned hospital.",
  staff: "Nurse and receptionist accounts assigned to your hospital.",
  schedules: "Configured doctor availability at your hospital.",
  queue: "Live waiting-room activity for your hospital.",
  payments: "Payment records connected to your hospital’s appointments.",
  reports: "Activity and performance for your assigned hospital only.",
};

function patientName(patient) {
  return patient?.user?.name || "Patient";
}

function doctorName(doctor) {
  return doctor?.name || "Doctor";
}

function displayDate(value) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(value));
}

function availabilityLabel(value) {
  if (!value) return "Not configured";
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.join(", ");
  if (typeof value === "object") {
    const days = Array.isArray(value.days) ? value.days.join(", ") : "";
    const hours = value.start && value.end ? `${value.start}–${value.end}` : "";
    return [days, hours].filter(Boolean).join(" · ") || "Configured";
  }
  return String(value);
}

function SummaryCard({ label, value, detail, icon }) {
  return (
    <article className="admin-dashboard-metric hospital-admin-summary-card">
      <span className="admin-dashboard-metric-icon" aria-hidden="true">{icon}</span>
      <span>{label}</span>
      <strong>{value ?? "—"}</strong>
      <small>{detail}</small>
    </article>
  );
}

export default function HospitalAdminDashboard({ mode = "overview", readOnly = false }) {
  const [data, setData] = useState({});
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [activeSearch, setActiveSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [newStaffRole, setNewStaffRole] = useState("receptionist");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      if (mode === "overview") {
        const [analytics, hospitalData, appointmentData, bedData] = await Promise.all([
          api("/admin/analytics"),
          api("/admin/hospitals"),
          api("/admin/appointments?page=1&pageSize=6"),
          api("/admin/bed-availability"),
        ]);
        setData({
          analytics,
          hospital: hospitalData.hospitals?.[0] || null,
          appointments: appointmentData.appointments || [],
          beds: bedData.summary || {},
        });
      } else if (mode === "appointments") {
        const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
        if (activeSearch) params.set("search", activeSearch);
        setData(await api(`/admin/appointments?${params}`));
      } else if (mode === "patients") {
        const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
        if (activeSearch) params.set("search", activeSearch);
        setData(await api(`/admin/patients?${params}`));
      } else if (mode === "staff") {
        const [usersData, hospitalsData] = await Promise.all([
          api("/admin/users"),
          api("/admin/hospitals"),
        ]);
        setData({ ...usersData, hospital: hospitalsData.hospitals?.[0] || null });
      } else if (mode === "schedules") {
        const doctorData = await api("/admin/doctors");
        setData({ doctors: doctorData.doctors || [] });
      } else if (mode === "queue") {
        setData(await api("/admin/queues/live"));
      } else if (mode === "payments") {
        setData(await api(`/admin/payments?page=${page}&pageSize=${pageSize}`));
      } else if (mode === "reports") {
        setData(await api("/admin/analytics"));
      }
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, [activeSearch, mode, page]);

  useEffect(() => { void refresh(); }, [refresh]);

  const updateAppointment = async (appointmentId, status) => {
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await api(`/admin/appointments/${appointmentId}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      setNotice(`Appointment ${status.replaceAll("-", " ")}.`);
      await refresh();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  };

  const updateStaffStatus = async (user) => {
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await api(`/admin/users/${user._id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ isActive: !user.isActive }),
      });
      setNotice(`${user.name}’s account is now ${user.isActive ? "inactive" : "active"}.`);
      await refresh();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  };

  const createStaffMember = async (event) => {
    event.preventDefault();
    if (!data.hospital?._id) {
      setError("Your account is not assigned to an active hospital.");
      return;
    }
    const formElement = event.currentTarget;
    const formData = new FormData(formElement);
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await api(`/admin/${newStaffRole === "nurse" ? "nurses" : "receptionists"}`, {
        method: "POST",
        body: JSON.stringify({
          name: formData.get("name"),
          email: formData.get("email"),
          phone: formData.get("phone"),
          password: formData.get("password"),
          hospitalId: data.hospital._id,
        }),
      });
      formElement.reset();
      setNotice(`${newStaffRole === "nurse" ? "Nurse" : "Receptionist"} account created and assigned to your hospital.`);
      await refresh();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  };

  const searchForm = (placeholder) => (
    <form className="hospital-admin-search" onSubmit={(event) => {
      event.preventDefault();
      setPage(1);
      setActiveSearch(search.trim());
    }}>
      <label>
        <span className="sr-only">Search this list</span>
        <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={placeholder} />
      </label>
      <button className="button button-outline button-small" type="submit">Search</button>
    </form>
  );

  const pagination = (totalPages = 1) => (
    <div className="hospital-admin-pagination">
      <button className="subtle-button" type="button" disabled={page <= 1} onClick={() => setPage((current) => current - 1)}>Previous</button>
      <span>Page {page} of {Math.max(1, totalPages)}</span>
      <button className="subtle-button" type="button" disabled={page >= totalPages} onClick={() => setPage((current) => current + 1)}>Next</button>
    </div>
  );

  if (loading) return <div className="loading-line page-loading">Loading your hospital workspace…</div>;

  return (
    <div className="hospital-admin-dashboard">
      <p className="hospital-admin-scope-note">You are viewing information for your assigned hospital. Platform-wide records are not shown here.</p>
      {error && <div className="inline-error error-banner" role="alert">{error}</div>}
      {notice && <div className="success-banner" role="status">{notice}</div>}

      {mode === "overview" && <>
        <section className="hospital-admin-welcome">
          <div>
            <span className="eyebrow">YOUR HOSPITAL</span>
            <h2>{data.hospital?.name || "Hospital workspace"}</h2>
            <p>{data.hospital?.address?.city || "Assigned hospital"} · {pageCopy.overview}</p>
          </div>
          <Link className="button button-primary button-small" to="/admin/hospitals">Manage hospital profile</Link>
        </section>
        <div className="admin-dashboard-metrics hospital-admin-metrics">
          <SummaryCard label="Appointments today" value={data.analytics?.metrics?.todayAppointments} detail="Visits scheduled today" icon="◷" />
          <SummaryCard label="Active doctors" value={data.analytics?.metrics?.totalDoctors} detail="Doctors at your hospital" icon="✚" />
          <SummaryCard label="Patients served" value={data.analytics?.metrics?.totalPatients} detail="Patients linked to this hospital" icon="♙" />
          <SummaryCard label="Beds available" value={data.beds?.availableBeds} detail="Current hospital inventory" icon="▣" />
        </div>
        <SmartHospitalOverviewWidget />
        {!readOnly && <SmartAssignmentPanel onAssigned={refresh} />}
        <section className="admin-overview-card hospital-admin-quick-actions">
          <div className="admin-overview-card-heading"><div><h2>Common tasks</h2><p>Choose an area to manage.</p></div></div>
          <div className="hospital-admin-action-grid">
            {[
              ["/admin/departments", "Departments", "Manage services and specialties"],
              ["/admin/doctors", "Doctors", "Update clinician profiles"],
              ["/admin/staff", "Reception team", "Add or manage receptionists"],
              ["/admin/appointments", "Appointments", "Review upcoming visits"],
              ["/admin/beds", "Beds & rooms", "Update capacity and occupancy"],
              ["/admin/reports", "Hospital reports", "Review local activity"],
            ].map(([to, label, description]) => <Link className="hospital-admin-action" to={to} key={to}>
              <strong>{label}</strong><span>{description}</span><b aria-hidden="true">→</b>
            </Link>)}
          </div>
        </section>
        <section className="admin-overview-card">
          <div className="admin-overview-card-heading"><div><h2>Recent appointments</h2><p>Latest visits at your hospital.</p></div><Link to="/admin/appointments">View all →</Link></div>
          {data.appointments?.length ? <div className="hospital-admin-table-wrap"><table className="hospital-admin-table">
            <thead><tr><th>Patient</th><th>Doctor</th><th>Date</th><th>Status</th></tr></thead>
            <tbody>{data.appointments.map((appointment) => <tr key={appointment._id}>
              <td>{patientName(appointment.patient)}</td><td>{doctorName(appointment.doctor)}</td>
              <td>{displayDate(appointment.date)} · {appointment.slot}</td>
              <td><span className={`status-pill status-${appointment.status}`}>{appointment.status}</span></td>
            </tr>)}</tbody>
          </table></div> : <p className="muted-copy">No appointments have been recorded for your hospital yet.</p>}
        </section>
      </>}

      {mode === "appointments" && <>
        {!readOnly && <SmartAssignmentPanel onAssigned={refresh} />}
        {searchForm("Search by patient, doctor, or appointment ID")}
        <section className="admin-overview-card">
          <div className="admin-overview-card-heading"><div><h2>Hospital appointments</h2><p>{data.total || 0} matching records</p></div></div>
          {data.appointments?.length ? <div className="hospital-admin-table-wrap"><table className="hospital-admin-table">
            <thead><tr><th>Patient</th><th>Doctor</th><th>Date</th><th>Status</th>{!readOnly && <th>Action</th>}</tr></thead>
            <tbody>{data.appointments.map((appointment) => <tr key={appointment._id}>
              <td>{patientName(appointment.patient)}</td><td>{doctorName(appointment.doctor)}</td>
              <td>{displayDate(appointment.date)} · {appointment.slot}</td>
              <td><span className={`status-pill status-${appointment.status}`}>{appointment.status}</span></td>
              {!readOnly && <td>{appointment.status === "pending" ? <span className="hospital-admin-row-actions">
                <button className="subtle-button" type="button" disabled={saving} onClick={() => updateAppointment(appointment._id, "confirmed")}>Confirm</button>
                <button className="subtle-button department-delete-button" type="button" disabled={saving} onClick={() => updateAppointment(appointment._id, "rejected")}>Decline</button>
              </span> : "—"}</td>}
            </tr>)}</tbody>
          </table></div> : <p className="muted-copy">No appointments match this search.</p>}
          {pagination(data.totalPages)}
        </section>
      </>}

      {mode === "patients" && <>
        {searchForm("Search by name, email, or phone")}
        <section className="admin-overview-card">
          <div className="admin-overview-card-heading"><div><h2>Patients linked to this hospital</h2><p>Only hospital-associated profile details are shown.</p></div></div>
          {data.patients?.length ? <div className="hospital-admin-table-wrap"><table className="hospital-admin-table">
            <thead><tr><th>Patient</th><th>Contact</th><th>Age</th><th>Gender</th><th>Appointments</th></tr></thead>
            <tbody>{data.patients.map((patient) => <tr key={patient._id}>
              <td>{patientName(patient)}</td><td>{patient.user?.email || patient.phone || "—"}</td>
              <td>{patient.age ?? "—"}</td><td>{patient.gender || "—"}</td>
              <td><Link to={`/admin/appointments?search=${encodeURIComponent(patientName(patient))}`}>View appointments</Link></td>
            </tr>)}</tbody>
          </table></div> : <p className="muted-copy">No patients are linked to your hospital yet.</p>}
          {pagination(data.totalPages)}
        </section>
      </>}

      {mode === "staff" && <>
        <section className="admin-overview-card">
          <div className="admin-overview-card-heading"><div><h2>Add hospital staff</h2><p>The account will be assigned to {data.hospital?.name || "your hospital"}.</p></div></div>
          {!data.hospital ? <p className="inline-error" role="alert">Your account is not assigned to an active hospital.</p> : <form className="manage-form hospital-admin-receptionist-form" onSubmit={createStaffMember}>
            <label>Role<select value={newStaffRole} onChange={(event) => setNewStaffRole(event.target.value)}><option value="receptionist">Receptionist</option><option value="nurse">Nurse</option></select></label>
            <label>Full name<input name="name" minLength="2" maxLength="80" required /></label>
            <label>Email address<input name="email" type="email" required /></label>
            <label>Phone<input name="phone" minLength="7" maxLength="30" required /></label>
            <label>Temporary password<input name="password" type="password" minLength="12" maxLength="128" autoComplete="new-password" required /></label>
            <button className="button button-primary button-small" disabled={saving}>{saving ? "Creating…" : `Create ${newStaffRole === "nurse" ? "nurse" : "receptionist"}`}</button>
          </form>}
        </section>
        <section className="admin-overview-card">
          <div className="admin-overview-card-heading"><div><h2>Hospital staff</h2><p>Nurses and receptionists assigned to your hospital.</p></div></div>
          {data.users?.length ? <div className="hospital-admin-table-wrap"><table className="hospital-admin-table">
            <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>{data.users.map((member) => <tr key={member._id}>
              <td>{member.name}</td><td>{member.email}</td><td>{member.role === "nurse" ? "Nurse" : "Receptionist"}</td>
              <td><span className={`status-pill ${member.isActive ? "status-confirmed" : "status-cancelled"}`}>{member.isActive ? "Active" : "Inactive"}</span></td>
              <td><Link className="subtle-button" to={`/admin/roles?user=${member._id}`}>Permissions</Link> <button className="subtle-button" type="button" disabled={saving} onClick={() => updateStaffStatus(member)}>{member.isActive ? "Deactivate" : "Reactivate"}</button></td>
            </tr>)}</tbody>
          </table></div> : <p className="muted-copy">No hospital staff accounts are assigned to your hospital yet.</p>}
        </section>
      </>}

      {mode === "schedules" && <section className="admin-overview-card">
        <div className="admin-overview-card-heading"><div><h2>Doctor availability</h2><p>Configured availability for your hospital’s doctors.</p></div><Link to="/admin/doctors">Manage doctors →</Link></div>
        {data.doctors?.length ? <div className="hospital-admin-table-wrap"><table className="hospital-admin-table">
          <thead><tr><th>Doctor</th><th>Department</th><th>Availability</th><th>Action</th></tr></thead>
          <tbody>{data.doctors.map((doctor) => <tr key={doctor._id}>
            <td>{doctor.name}</td><td>{doctor.department?.name || "—"}</td>
            <td>{availabilityLabel(doctor.availability)}</td><td><Link to="/admin/doctors">Edit doctor</Link></td>
          </tr>)}</tbody>
        </table></div> : <p className="muted-copy">No doctors are assigned to your hospital.</p>}
      </section>}

      {mode === "queue" && <section className="admin-overview-card">
        <div className="admin-overview-card-heading"><div><h2>Today’s clinic queues</h2><p>Live queue totals for your hospital.</p></div></div>
        {data.queues?.length ? <div className="hospital-admin-table-wrap"><table className="hospital-admin-table">
          <thead><tr><th>Doctor</th><th>Specialty</th><th>Waiting</th><th>Scheduled</th><th>Queue</th></tr></thead>
          <tbody>{data.queues.map(({ doctor, queue }) => <tr key={`${doctor.id}-${queue.date}`}>
            <td>{doctor.name}</td><td>{doctor.speciality}</td><td>{queue.waitingCount}</td>
            <td>{queue.scheduledCount}</td><td>{queue.isPaused ? "Paused" : "Active"}</td>
          </tr>)}</tbody>
        </table></div> : <p className="muted-copy">No active queues for today.</p>}
      </section>}

      {mode === "payments" && <>
        <div className="admin-dashboard-metrics hospital-admin-metrics">
          <SummaryCard label="Online payments" value={`₹${Number(data.summary?.paidOnline || 0).toLocaleString("en-IN")}`} detail="Paid online" icon="₹" />
          <SummaryCard label="Cash collected" value={`₹${Number(data.summary?.cashCollected || 0).toLocaleString("en-IN")}`} detail="Verified at the hospital" icon="▣" />
          <SummaryCard label="Pending cash" value={data.summary?.pendingCash ?? "—"} detail="Awaiting collection" icon="◷" />
          <SummaryCard label="Refunds pending" value={data.summary?.refundPending ?? "—"} detail="Requires follow-up" icon="↺" />
        </div>
        <section className="admin-overview-card">
          <div className="admin-overview-card-heading"><div><h2>Hospital payments</h2><p>Records for your hospital’s appointments.</p></div></div>
          {data.payments?.length ? <div className="hospital-admin-table-wrap"><table className="hospital-admin-table">
            <thead><tr><th>Patient</th><th>Doctor</th><th>Amount</th><th>Method</th><th>Status</th><th>Date</th></tr></thead>
            <tbody>{data.payments.map((payment) => <tr key={payment.id}>
              <td>{payment.patient?.name || "Patient"}</td><td>{payment.appointment?.doctor || "Doctor"}</td>
              <td>{payment.currency} {payment.amount}</td><td>{payment.paymentMethod}</td>
              <td><span className={`status-pill status-${payment.status}`}>{payment.status}</span></td>
              <td>{displayDate(payment.createdAt)}</td>
            </tr>)}</tbody>
          </table></div> : <p className="muted-copy">No payment records are available for this hospital.</p>}
          {pagination(data.totalPages)}
        </section>
      </>}

      {mode === "reports" && <>
        <div className="admin-dashboard-metrics hospital-admin-metrics">
          <SummaryCard label="Appointments" value={data.metrics?.totalAppointments} detail="All recorded visits" icon="▦" />
          <SummaryCard label="Completed visits" value={data.metrics?.completedAppointments} detail="Consultations completed" icon="✓" />
          <SummaryCard label="Pending appointments" value={data.metrics?.pendingAppointments} detail="Awaiting confirmation" icon="◷" />
          <SummaryCard label="Revenue received" value={`₹${Number(data.metrics?.revenue || 0).toLocaleString("en-IN")}`} detail="Verified payments" icon="₹" />
        </div>
        <section className="admin-overview-card">
          <div className="admin-overview-card-heading"><div><h2>Recent appointment activity</h2><p>Daily totals for the last 30 days.</p></div></div>
          {data.demand?.daily?.length ? <div className="hospital-admin-report-list">
            {data.demand.daily.map((item) => <div key={item._id}><span>{displayDate(item._id)}</span><strong>{item.appointments} appointments</strong></div>)}
          </div> : <p className="muted-copy">No appointment activity recorded in this period.</p>}
        </section>
      </>}
    </div>
  );
}

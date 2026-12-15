import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api/client";

const emptySummary = { appointments: 0, admissions: 0, availableBeds: 0, activeEmergencies: 0 };

export default function NurseDashboard() {
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [appointments, admissions, beds, emergencies] = await Promise.all([
        api("/admin/appointments?page=1&pageSize=1"),
        api("/admissions/bookings"),
        api("/beds?page=1&pageSize=1"),
        api("/emergency/requests"),
      ]);
      setSummary({
        appointments: appointments.total || 0,
        admissions: admissions.bookings?.filter((item) => !["completed", "cancelled", "rejected"].includes(item.status)).length || 0,
        availableBeds: beds.summary?.availableBeds || 0,
        activeEmergencies: emergencies.requests?.filter((item) => item.status !== "closed").length || 0,
      });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const metrics = [
    ["Appointments", summary?.appointments, "/nurse/appointments"],
    ["Active admissions", summary?.admissions, "/nurse/admissions"],
    ["Available beds", summary?.availableBeds, "/nurse/beds"],
    ["Open emergency requests", summary?.activeEmergencies, "/nurse/emergency"],
  ];

  return <main className="hospital-admin-dashboard">
    <header className="hospital-admin-welcome">
      <div><span className="eyebrow">HOSPITAL OPERATIONS</span><h1>Nurse dashboard</h1><p>Operational information for your assigned hospital. Medical record contents are not available in this workspace.</p></div>
      <button type="button" className="button button-outline" onClick={() => void refresh()} disabled={loading}>{loading ? "Refreshing…" : "Refresh"}</button>
    </header>
    {error && <p className="inline-error" role="alert">{error}</p>}
    <section className="admin-dashboard-metrics hospital-admin-metrics" aria-label="Hospital operations summary">
      {metrics.map(([label, value, to]) => <Link className="admin-dashboard-metric hospital-admin-summary-card" to={to} key={label}>
        <span>{label}</span><strong>{loading && !summary ? "—" : (value ?? emptySummary[label] ?? 0).toLocaleString("en-IN")}</strong>
      </Link>)}
    </section>
    <section className="admin-overview-card hospital-admin-quick-actions">
      <div className="staff-section-heading"><div><h2>Operational workspaces</h2><p>Access only the workflows needed for hospital operations.</p></div></div>
      <div className="hospital-admin-action-grid">
        <Link className="hospital-admin-action" to="/nurse/appointments"><strong>Appointments</strong><small>Review scheduled visits at your hospital</small></Link>
        <Link className="hospital-admin-action" to="/nurse/admissions"><strong>Admissions</strong><small>Review requests and update admission status</small></Link>
        <Link className="hospital-admin-action" to="/nurse/beds"><strong>Bed inventory</strong><small>Review availability and record bed assignments</small></Link>
        <Link className="hospital-admin-action" to="/nurse/emergency"><strong>Emergency queue</strong><small>Review and update emergency request status</small></Link>
      </div>
    </section>
  </main>;
}

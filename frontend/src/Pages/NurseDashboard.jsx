import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api/client";
import SmartHospitalOverviewWidget from "../Components/SmartHospitalOverviewWidget";
import useAppointmentUpdates from "../hooks/useAppointmentUpdates";

const emptySummary = { appointments: 0, admissions: 0, availableBeds: 0, activeEmergencies: 0 };

export default function NurseDashboard() {
  const [summary, setSummary] = useState(null);
  const [nurseRequests, setNurseRequests] = useState([]);
  const [requestFilter, setRequestFilter] = useState("active");
  const [availabilityStatus, setAvailabilityStatus] = useState("available");
  const [savingAvailability, setSavingAvailability] = useState(false);
  const [actionId, setActionId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadNurseRequests = useCallback(async () => {
    try {
      const data = await api("/coordination/nurse-requests?status=all");
      setNurseRequests(data.requests || []);
    } catch {
      // Surface main errors via refresh()
    }
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [appointments, admissions, beds, emergencies, nurseReqRes] = await Promise.all([
        api("/admin/appointments?page=1&pageSize=1"),
        api("/admissions/bookings"),
        api("/beds?page=1&pageSize=1"),
        api("/emergency/requests"),
        api("/coordination/nurse-requests?status=all"),
      ]);
      setSummary({
        appointments: appointments.total || 0,
        admissions: admissions.bookings?.filter((item) => !["completed", "cancelled", "rejected"].includes(item.status)).length || 0,
        availableBeds: beds.summary?.availableBeds || 0,
        activeEmergencies: emergencies.requests?.filter((item) => item.status !== "closed").length || 0,
      });
      setNurseRequests(nurseReqRes.requests || []);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const connection = useAppointmentUpdates(loadNurseRequests, null, {
    "nurse:request:created": (payload) => {
      if (payload?.request) {
        setNotice(`New ${payload.request.priority.toUpperCase()} request from ${payload.request.doctorName}: ${payload.request.requestType} (Room ${payload.request.roomNumber}).`);
      }
      void loadNurseRequests();
    },
    "nurse:request:updated": () => {
      void loadNurseRequests();
    },
    "nurse:request:escalated": (payload) => {
      if (payload?.request) {
        setNotice(`ESCALATED EMERGENCY: ${payload.request.doctorName} waiting in Room ${payload.request.roomNumber} (${payload.request.patientCode}).`);
      }
      void loadNurseRequests();
    },
  });

  const handleAccept = async (id) => {
    setActionId(id);
    setError("");
    setNotice("");
    try {
      const res = await api(`/coordination/nurse-requests/${encodeURIComponent(id)}/accept`, { method: "PATCH" });
      setNotice(`Accepted ${res.request.requestType} for ${res.request.patientCode} (Room ${res.request.roomNumber}).`);
      await loadNurseRequests();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setActionId("");
    }
  };

  const handleComplete = async (id) => {
    setActionId(id);
    setError("");
    setNotice("");
    try {
      const res = await api(`/coordination/nurse-requests/${encodeURIComponent(id)}/complete`, {
        method: "PATCH",
        body: JSON.stringify({ completionNote: "Assistance completed at bedside." }),
      });
      setNotice(`Completed ${res.request.requestType} for ${res.request.patientCode}.`);
      await loadNurseRequests();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setActionId("");
    }
  };

  const updateAvailability = async (nextStatus) => {
    setAvailabilityStatus(nextStatus);
    setSavingAvailability(true);
    setError("");
    try {
      await api("/coordination/nurses/availability", {
        method: "PATCH",
        body: JSON.stringify({ availabilityStatus: nextStatus }),
      });
      setNotice(`Your duty status is now ${nextStatus.replace("-", " ")}.`);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSavingAvailability(false);
    }
  };

  const activeRequests = nurseRequests.filter((item) => ["pending", "accepted"].includes(item.status));
  const escalatedRequests = activeRequests.filter((item) => item.escalated);
  const displayedRequests = requestFilter === "active" ? activeRequests : nurseRequests;

  const metrics = [
    ["Appointments", summary?.appointments, "/nurse/appointments"],
    ["Active admissions", summary?.admissions, "/nurse/admissions"],
    ["Available beds", summary?.availableBeds, "/nurse/beds"],
    ["Open emergency requests", summary?.activeEmergencies, "/nurse/emergency"],
  ];

  return (
    <main className="hospital-admin-dashboard">
      <header className="hospital-admin-welcome">
        <div>
          <span className="eyebrow">HOSPITAL OPERATIONS · {connection === "live" ? "LIVE SOCKET" : "AUTO-REFRESH"}</span>
          <h1>Nurse dashboard</h1>
          <p>Real-time doctor assistance requests, ward operations, and bed coordination for your assigned hospital.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
            <span className="sr-only">Duty availability</span>
            <select
              value={availabilityStatus}
              disabled={savingAvailability}
              onChange={(e) => void updateAvailability(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="available">Status: Available</option>
              <option value="busy">Status: Busy</option>
              <option value="off-duty">Status: Off-duty</option>
            </select>
          </label>
          <button type="button" className="button button-outline" onClick={() => void refresh()} disabled={loading}>
            {loading ? "Refreshing…" : "Refresh"}
          </button>
        </div>
      </header>

      {error && <p className="inline-error" role="alert">{error}</p>}
      {notice && (
        <div className="success-banner" role="status">
          <span>✓</span>{notice}
          <button type="button" onClick={() => setNotice("")} aria-label="Dismiss">×</button>
        </div>
      )}

      {escalatedRequests.length > 0 && (
        <section
          className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900 dark:border-red-900/70 dark:bg-red-950/50 dark:text-red-200"
          role="alert"
        >
          <strong className="font-semibold">
            {escalatedRequests.length} Escalated Emergency Request{escalatedRequests.length === 1 ? "" : "s"} Requiring Immediate Response
          </strong>
          <div className="mt-1 text-xs">
            {escalatedRequests.map((r) => `${r.doctorName} · Room ${r.roomNumber} · ${r.patientCode} (${r.requestType})`).join(" | ")}
          </div>
        </section>
      )}

      <section className="admin-dashboard-metrics hospital-admin-metrics" aria-label="Hospital operations summary">
        {metrics.map(([label, value, to]) => (
          <Link className="admin-dashboard-metric hospital-admin-summary-card" to={to} key={label}>
            <span>{label}</span>
            <strong>{loading && !summary ? "—" : (value ?? emptySummary[label] ?? 0).toLocaleString("en-IN")}</strong>
          </Link>
        ))}
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900" id="nurse-assistance-queue">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
          <div>
            <span className="text-xs font-semibold tracking-[0.14em] text-teal-700 uppercase dark:text-teal-400">
              REAL-TIME DOCTOR ASSISTANCE QUEUE
            </span>
            <h2 className="mt-1 text-lg font-semibold text-slate-900 dark:text-slate-100">
              Incoming Assistance Requests ({activeRequests.length} active)
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Accept requests immediately to notify the doctor and prevent escalation, then mark complete once done.
            </p>
          </div>
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs font-medium dark:border-slate-700 dark:bg-slate-800" role="group" aria-label="Filter nurse requests">
            <button
              type="button"
              onClick={() => setRequestFilter("active")}
              className={`rounded-md px-3 py-1.5 transition ${requestFilter === "active" ? "bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white" : "text-slate-600 dark:text-slate-400"}`}
            >
              Active Queue ({activeRequests.length})
            </button>
            <button
              type="button"
              onClick={() => setRequestFilter("history")}
              className={`rounded-md px-3 py-1.5 transition ${requestFilter === "history" ? "bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white" : "text-slate-600 dark:text-slate-400"}`}
            >
              Request History ({nurseRequests.length})
            </button>
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          {displayedRequests.length ? (
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500 uppercase dark:border-slate-800 dark:text-slate-400">
                  <th className="py-2 pr-3">Doctor</th>
                  <th className="py-2 pr-3">Patient ID</th>
                  <th className="py-2 pr-3">Room</th>
                  <th className="py-2 pr-3">Request Type</th>
                  <th className="py-2 pr-3">Priority</th>
                  <th className="py-2 pr-3">Request Time</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {displayedRequests.map((req) => (
                  <tr key={req.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-3 pr-3 font-medium text-slate-900 dark:text-slate-100">{req.doctorName}</td>
                    <td className="py-3 pr-3">
                      <div className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">{req.patientCode}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">{req.patientName}</div>
                    </td>
                    <td className="py-3 pr-3 font-semibold text-slate-800 tabular-nums dark:text-slate-200">{req.roomNumber}</td>
                    <td className="py-3 pr-3">
                      <div className="font-medium text-slate-900 dark:text-slate-100">{req.requestType}</div>
                      {req.notes && <div className="text-xs text-slate-500 dark:text-slate-400">{req.notes}</div>}
                    </td>
                    <td className="py-3 pr-3 text-xs font-semibold uppercase tabular-nums">
                      <span className={
                        req.priority === "emergency" || req.escalated
                          ? "text-red-600 dark:text-red-400"
                          : req.priority === "urgent"
                            ? "text-amber-600 dark:text-amber-400"
                            : "text-emerald-700 dark:text-emerald-400"
                      }>
                        {req.priority}{req.escalated ? " · ESCALATED" : ""}
                      </span>
                    </td>
                    <td className="py-3 pr-3 text-xs text-slate-600 tabular-nums dark:text-slate-400">
                      {new Date(req.createdAt).toLocaleTimeString()}
                    </td>
                    <td className="py-3 pr-3 text-xs font-semibold uppercase text-slate-700 dark:text-slate-300">
                      {req.status}
                      {req.acceptedByName && <div className="text-[11px] font-normal normal-case text-slate-500 dark:text-slate-400">{req.acceptedByName}</div>}
                    </td>
                    <td className="py-3 text-right">
                      <div className="inline-flex items-center justify-end gap-2">
                        {req.status === "pending" && (
                          <button
                            type="button"
                            disabled={actionId === req.id}
                            onClick={() => void handleAccept(req.id)}
                            className="button button-primary button-small whitespace-nowrap"
                          >
                            {actionId === req.id ? "Updating…" : "Accept"}
                          </button>
                        )}
                        {["pending", "accepted"].includes(req.status) ? (
                          <button
                            type="button"
                            disabled={actionId === req.id}
                            onClick={() => void handleComplete(req.id)}
                            className="button button-outline button-small whitespace-nowrap"
                          >
                            {actionId === req.id ? "Saving…" : "Complete"}
                          </button>
                        ) : (
                          <span className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
                            {req.completedAt ? new Date(req.completedAt).toLocaleTimeString() : "Closed"}
                          </span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
              {requestFilter === "active"
                ? "No pending nurse assistance requests right now. New doctor requests appear automatically in real time."
                : "No assistance requests have been logged yet."}
            </p>
          )}
        </div>
      </section>

      <SmartHospitalOverviewWidget />

      <section className="admin-overview-card hospital-admin-quick-actions">
        <div className="staff-section-heading">
          <div>
            <h2>Operational workspaces</h2>
            <p>Access only the workflows needed for hospital operations.</p>
          </div>
        </div>
        <div className="hospital-admin-action-grid">
          <Link className="hospital-admin-action" to="/nurse/appointments"><strong>Appointments</strong><small>Review scheduled visits at your hospital</small></Link>
          <Link className="hospital-admin-action" to="/nurse/admissions"><strong>Admissions</strong><small>Review requests and update admission status</small></Link>
          <Link className="hospital-admin-action" to="/nurse/beds"><strong>Bed inventory</strong><small>Review availability and record bed assignments</small></Link>
          <Link className="hospital-admin-action" to="/nurse/emergency"><strong>Emergency queue</strong><small>Review and update emergency request status</small></Link>
        </div>
      </section>
    </main>
  );
}

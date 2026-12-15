import { useCallback, useEffect, useState } from "react";
import { api, formatDate, hospitalDate } from "../api/client";
import {
  CALENDAR_CELL_STATUS,
  HALF_DAY_PERIODS,
  HOLIDAY_TYPE_MAP,
  LEAVE_TYPE_MAP,
  LEAVE_TYPES,
  SCHEDULE_TYPE_MAP,
  WORKING_DAY_SHORT_MAP,
} from "../constants/schedules";

function shiftIsoDate(dateStr, days) {
  const date = new Date(`${dateStr}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export default function DoctorSchedulePortal() {
  const [activeTab, setActiveTab] = useState("calendar");
  const [calendarView, setCalendarView] = useState("weekly");
  const [anchorDate, setAnchorDate] = useState(hospitalDate(0));

  const [metrics, setMetrics] = useState({});
  const [schedules, setSchedules] = useState([]);
  const [calendarData, setCalendarData] = useState({ dates: [], doctors: [], holidays: [] });
  const [leaves, setLeaves] = useState([]);
  const [holidays, setHolidays] = useState([]);
  const [appointments, setAppointments] = useState([]);

  const [leaveModalOpen, setLeaveModalOpen] = useState(false);
  const [leaveForm, setLeaveForm] = useState({
    leaveType: "full_day",
    halfDayPeriod: "morning",
    startDate: hospitalDate(1),
    endDate: hospitalDate(1),
    reason: "",
  });
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [dashRes, schedRes, leaveRes, holidayRes, apptRes] = await Promise.all([
        api("/schedules/dashboard"),
        api("/schedules"),
        api("/schedules/leaves"),
        api("/schedules/holidays"),
        api("/appointments/me?page=1&pageSize=25"),
      ]);
      setMetrics(dashRes.metrics || {});
      setSchedules(schedRes.schedules || []);
      setLeaves(leaveRes.leaves || []);
      setHolidays(holidayRes.holidays || []);
      setAppointments(apptRes.appointments || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadCalendar = useCallback(async () => {
    try {
      const data = await api(`/schedules/calendar?view=${encodeURIComponent(calendarView)}&date=${encodeURIComponent(anchorDate)}`);
      setCalendarData(data);
    } catch (err) {
      setError(err.message);
    }
  }, [calendarView, anchorDate]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    loadCalendar();
  }, [loadCalendar]);

  const handleSubmitLeave = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await api("/schedules/leaves", {
        method: "POST",
        body: JSON.stringify({
          leaveType: leaveForm.leaveType,
          halfDayPeriod: leaveForm.leaveType === "half_day" ? leaveForm.halfDayPeriod : null,
          startDate: leaveForm.startDate,
          endDate: leaveForm.endDate,
          reason: leaveForm.reason,
        }),
      });
      setLeaveModalOpen(false);
      setLeaveForm({
        leaveType: "full_day",
        halfDayPeriod: "morning",
        startDate: hospitalDate(1),
        endDate: hospitalDate(1),
        reason: "",
      });
      setNotice("Leave request submitted for hospital admin approval.");
      await Promise.all([loadAll(), loadCalendar()]);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleCancelLeave = async (leaveId) => {
    if (!window.confirm("Cancel this leave request?")) return;
    setError("");
    setNotice("");
    try {
      await api(`/schedules/leaves/${encodeURIComponent(leaveId)}/cancel`, { method: "PATCH" });
      setNotice("Leave request cancelled.");
      await Promise.all([loadAll(), loadCalendar()]);
    } catch (err) {
      setError(err.message);
    }
  };

  const doctorCalendarRow = calendarData.doctors?.[0] || null;

  return (
    <div className="sched-page">
      <div className="sched-toolbar">
        <div>
          <h2 className="sched-portal-subtitle">Clinical Schedule, Leaves &amp; Upcoming Visits</h2>
          <p className="muted-copy">Review your active duty shifts, request leave, and monitor booked appointment slots.</p>
        </div>
        <button type="button" className="button button-primary" onClick={() => setLeaveModalOpen(true)}>
          + Request Leave
        </button>
      </div>

      <section className="sched-kpi-grid sched-kpi-grid-4" aria-label="Doctor schedule metrics">
        <article className="sched-kpi-card">
          <span>Active Schedules</span>
          <strong className="tabular-nums">{metrics.totalActiveSchedules ?? 0}</strong>
          <small>Configured weekly shifts</small>
        </article>
        <article className="sched-kpi-card">
          <span>Today&apos;s Open Slots</span>
          <strong className="tabular-nums">{metrics.todayAvailableSlots ?? 0}</strong>
          <small>Available for patients today</small>
        </article>
        <article className="sched-kpi-card">
          <span>Pending Leave Requests</span>
          <strong className="tabular-nums">{metrics.pendingLeaveRequests ?? 0}</strong>
          <small>Awaiting admin review</small>
        </article>
        <article className="sched-kpi-card">
          <span>Upcoming Holidays</span>
          <strong className="tabular-nums">{metrics.upcomingHolidaysCount ?? 0}</strong>
          <small>Hospital closure days</small>
        </article>
      </section>

      {notice && <p className="success-banner" role="status">{notice}</p>}
      {error && <p className="inline-error" role="alert">{error}</p>}

      <div className="sched-tabs" role="tablist">
        {[
          { id: "calendar", label: "My Calendar" },
          { id: "schedules", label: `Assigned Schedules (${schedules.length})` },
          { id: "leaves", label: `Leave Requests (${leaves.length})` },
          { id: "appointments", label: `Appointments (${appointments.length})` },
          { id: "holidays", label: `Hospital Holidays (${holidays.length})` },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            className={`sched-tab-btn${activeTab === tab.id ? " active" : ""}`}
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === "calendar" && (
        <section className="sched-panel">
          <div className="sched-calendar-controls">
            <div className="sched-segmented">
              {["daily", "weekly", "monthly"].map((v) => (
                <button key={v} type="button" className={calendarView === v ? "active" : ""} onClick={() => setCalendarView(v)}>
                  {v.charAt(0).toUpperCase() + v.slice(1)}
                </button>
              ))}
            </div>
            <div className="sched-date-nav">
              <button type="button" className="subtle-button" onClick={() => setAnchorDate((d) => shiftIsoDate(d, calendarView === "daily" ? -1 : calendarView === "monthly" ? -30 : -7))}>Prev</button>
              <input type="date" value={anchorDate} onChange={(e) => e.target.value && setAnchorDate(e.target.value)} />
              <button type="button" className="subtle-button" onClick={() => setAnchorDate(hospitalDate(0))}>Today</button>
              <button type="button" className="subtle-button" onClick={() => setAnchorDate((d) => shiftIsoDate(d, calendarView === "daily" ? 1 : calendarView === "monthly" ? 30 : 7))}>Next</button>
            </div>
          </div>

          {doctorCalendarRow ? (
            <div className="sched-doctor-days-grid">
              {doctorCalendarRow.days.map((cell) => {
                const meta = CALENDAR_CELL_STATUS[cell.status] || CALENDAR_CELL_STATUS.off_duty;
                return (
                  <article key={cell.date} className={`sched-doctor-day-card ${meta.className}`}>
                    <div className="sched-doctor-day-head">
                      <strong className="tabular-nums">{cell.date}</strong>
                      <span>{meta.label}</span>
                    </div>
                    <p className="tabular-nums">
                      {cell.holiday
                        ? cell.holiday.name
                        : cell.totalSlots > 0
                          ? `${cell.availableSlots} open · ${cell.bookedSlots} booked`
                          : "No clinical shift scheduled"}
                    </p>
                  </article>
                );
              })}
            </div>
          ) : loading ? (
            <div className="loading-line">Loading your calendar…</div>
          ) : (
            <div className="empty-state"><strong>No calendar schedule assigned</strong><p>Contact your hospital administrator to configure your weekly clinical roster.</p></div>
          )}
        </section>
      )}

      {activeTab === "schedules" && (
        <section className="sched-panel">
          <h2>Assigned Weekly Schedules</h2>
          {schedules.length > 0 ? (
            <div className="sched-table-wrap">
              <table className="sched-table">
                <thead>
                  <tr>
                    <th>Hospital &amp; Dept</th>
                    <th>Schedule Type</th>
                    <th>Working Days</th>
                    <th>Hours &amp; Break</th>
                    <th>Duration &amp; Fee</th>
                    <th>Effective Range</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {schedules.map((sch) => (
                    <tr key={sch._id}>
                      <td><strong>{sch.hospitalId?.name}</strong><small>{sch.departmentId?.name}</small></td>
                      <td>{SCHEDULE_TYPE_MAP[sch.scheduleType] || sch.scheduleType}</td>
                      <td>{(sch.workingDays || []).map((d) => WORKING_DAY_SHORT_MAP[d] || d).join(", ")}</td>
                      <td className="tabular-nums"><strong>{sch.startTime} – {sch.endTime}</strong><small>{sch.breakStartTime && sch.breakEndTime ? `Break ${sch.breakStartTime}–${sch.breakEndTime}` : "No break"}</small></td>
                      <td className="tabular-nums"><strong>{sch.slotDuration} min</strong><small>₹{sch.consultationFee}</small></td>
                      <td className="tabular-nums">{String(sch.effectiveStartDate).slice(0, 10)} {sch.effectiveEndDate ? `to ${String(sch.effectiveEndDate).slice(0, 10)}` : "(Ongoing)"}</td>
                      <td><span className={`sched-status-badge sched-status-${sch.status}`}>{sch.status}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="empty-state"><strong>No active schedules assigned</strong><p>Your hospital admin can assign recurring weekly shifts from the Schedule Dashboard.</p></div>
          )}
        </section>
      )}

      {activeTab === "leaves" && (
        <section className="sched-panel">
          <div className="sched-panel-header">
            <div>
              <h2>My Leave Requests</h2>
              <p>Submit full-day, half-day, or emergency leave. Approved leaves automatically block booking slots.</p>
            </div>
            <button type="button" className="button button-primary" onClick={() => setLeaveModalOpen(true)}>+ Request Leave</button>
          </div>
          {leaves.length > 0 ? (
            <div className="sched-table-wrap">
              <table className="sched-table">
                <thead>
                  <tr>
                    <th>Leave Type</th>
                    <th>Dates</th>
                    <th>Reason</th>
                    <th>Status</th>
                    <th>Review Note</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {leaves.map((leave) => (
                    <tr key={leave._id}>
                      <td><strong>{LEAVE_TYPE_MAP[leave.leaveType] || leave.leaveType}</strong>{leave.halfDayPeriod && <small>{leave.halfDayPeriod}</small>}</td>
                      <td className="tabular-nums">{String(leave.startDate).slice(0, 10)} to {String(leave.endDate).slice(0, 10)}</td>
                      <td>{leave.reason}</td>
                      <td><span className={`sched-status-badge sched-status-${leave.status}`}>{leave.status}</span></td>
                      <td>{leave.reviewNote || "—"}</td>
                      <td>
                        {["pending", "approved"].includes(leave.status) ? (
                          <button type="button" className="subtle-button sched-btn-danger" onClick={() => handleCancelLeave(leave._id)}>Cancel</button>
                        ) : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="empty-state"><strong>No leave requests submitted</strong><p>Use Request Leave when you need planned time off or emergency coverage.</p></div>
          )}
        </section>
      )}

      {activeTab === "appointments" && (
        <section className="sched-panel">
          <h2>Scheduled Patient Visits</h2>
          {appointments.length > 0 ? (
            <div className="sched-table-wrap">
              <table className="sched-table">
                <thead>
                  <tr>
                    <th>Patient</th>
                    <th>Date &amp; Slot</th>
                    <th>Hospital</th>
                    <th>Reason</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {appointments.map((appt) => (
                    <tr key={appt._id}>
                      <td><strong>{appt.patient?.user?.name || "Patient"}</strong><small>{appt.patient?.phone || ""}</small></td>
                      <td className="tabular-nums"><strong>{formatDate(appt.date)}</strong><small>{appt.slot}{appt.endTime ? ` – ${appt.endTime}` : ""}</small></td>
                      <td>{appt.hospital?.name || "MediBook"}</td>
                      <td>{appt.reasonForVisit || "Consultation"}</td>
                      <td><span className={`sched-status-badge sched-status-${appt.status === "confirmed" ? "active" : appt.status === "cancelled" || appt.status === "rejected" ? "rejected" : "pending"}`}>{appt.status}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="empty-state"><strong>No appointments scheduled</strong><p>Booked visits from patients will appear here automatically.</p></div>
          )}
        </section>
      )}

      {activeTab === "holidays" && (
        <section className="sched-panel">
          <h2>Hospital Holidays</h2>
          {holidays.length > 0 ? (
            <div className="sched-table-wrap">
              <table className="sched-table">
                <thead>
                  <tr>
                    <th>Holiday</th>
                    <th>Date</th>
                    <th>Type</th>
                    <th>Description</th>
                  </tr>
                </thead>
                <tbody>
                  {holidays.map((h) => (
                    <tr key={h._id}>
                      <td><strong>{h.name}</strong></td>
                      <td className="tabular-nums">{String(h.date).slice(0, 10)}</td>
                      <td>{HOLIDAY_TYPE_MAP[h.holidayType] || h.holidayType}</td>
                      <td>{h.description || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="empty-state"><strong>No upcoming hospital holidays</strong><p>Hospital-wide closures will display here when published.</p></div>
          )}
        </section>
      )}

      {leaveModalOpen && (
        <div className="sched-modal-backdrop" role="dialog" aria-modal="true" aria-label="Request leave">
          <div className="sched-modal sched-modal-sm">
            <div className="sched-modal-head">
              <div>
                <h2>Request Leave</h2>
                <p>Submit full-day, half-day, or emergency leave for review.</p>
              </div>
              <button type="button" className="subtle-button" onClick={() => setLeaveModalOpen(false)}>Close</button>
            </div>
            <form className="sched-modal-form" onSubmit={handleSubmitLeave}>
              <div className="sched-form-grid">
                <label>
                  Leave Type
                  <select value={leaveForm.leaveType} onChange={(e) => setLeaveForm({ ...leaveForm, leaveType: e.target.value })}>
                    {LEAVE_TYPES.map((lt) => (
                      <option key={lt.value} value={lt.value}>{lt.label}</option>
                    ))}
                  </select>
                </label>
                {leaveForm.leaveType === "half_day" && (
                  <label>
                    Shift Period
                    <select value={leaveForm.halfDayPeriod} onChange={(e) => setLeaveForm({ ...leaveForm, halfDayPeriod: e.target.value })}>
                      {HALF_DAY_PERIODS.map((p) => (
                        <option key={p.value} value={p.value}>{p.label}</option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
              <div className="sched-form-grid">
                <label>
                  Start Date
                  <input
                    type="date"
                    min={hospitalDate(0)}
                    value={leaveForm.startDate}
                    onChange={(e) => setLeaveForm({ ...leaveForm, startDate: e.target.value, endDate: e.target.value > leaveForm.endDate ? e.target.value : leaveForm.endDate })}
                    required
                  />
                </label>
                <label>
                  End Date
                  <input
                    type="date"
                    min={leaveForm.startDate}
                    value={leaveForm.endDate}
                    onChange={(e) => setLeaveForm({ ...leaveForm, endDate: e.target.value })}
                    required
                  />
                </label>
              </div>
              <label>
                Reason
                <textarea
                  rows="3"
                  minLength="3"
                  maxLength="1000"
                  placeholder="Provide reason for leave request"
                  value={leaveForm.reason}
                  onChange={(e) => setLeaveForm({ ...leaveForm, reason: e.target.value })}
                  required
                />
              </label>
              <div className="sched-modal-actions">
                <button type="button" className="button button-outline" onClick={() => setLeaveModalOpen(false)}>Cancel</button>
                <button type="submit" className="button button-primary" disabled={saving}>{saving ? "Submitting…" : "Submit Leave Request"}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

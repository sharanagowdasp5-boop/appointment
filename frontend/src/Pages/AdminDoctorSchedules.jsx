import { useCallback, useEffect, useMemo, useState } from "react";
import { api, hospitalDate } from "../api/client";
import { useApp } from "../contexts/AppContext";
import { isPlatformAdminRole } from "../services/roleRouting";
import ScheduleFormModal from "../Components/ScheduleFormModal";
import {
  CALENDAR_CELL_STATUS,
  HALF_DAY_PERIODS,
  HOLIDAY_TYPE_MAP,
  HOLIDAY_TYPES,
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

function formatDayShort(dateStr) {
  const date = new Date(`${dateStr}T12:00:00.000Z`);
  return {
    weekday: date.toLocaleDateString("en", { weekday: "short", timeZone: "UTC" }),
    dayMonth: date.toLocaleDateString("en", { day: "numeric", month: "short", timeZone: "UTC" }),
  };
}

export default function AdminDoctorSchedules() {
  const { user } = useApp();
  const isPlatformAdmin = isPlatformAdminRole(user?.role);
  const lockedHospitalId = !isPlatformAdmin
    ? (user?.hospital?._id || user?.hospital || "")
    : "";

  const [activeTab, setActiveTab] = useState("calendar");
  const [selectedHospitalId, setSelectedHospitalId] = useState(lockedHospitalId);
  const [selectedDepartmentId, setSelectedDepartmentId] = useState("");
  const [selectedDoctorId, setSelectedDoctorId] = useState("");
  const [scheduleStatusFilter, setScheduleStatusFilter] = useState("all");
  const [leaveStatusFilter, setLeaveStatusFilter] = useState("all");
  const [calendarView, setCalendarView] = useState("weekly");
  const [calendarGrouping, setCalendarGrouping] = useState("doctor");
  const [anchorDate, setAnchorDate] = useState(hospitalDate(0));

  const [hospitals, setHospitals] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [doctors, setDoctors] = useState([]);

  const [metrics, setMetrics] = useState({
    totalDoctors: 0,
    availableDoctorsToday: 0,
    doctorsOnLeave: 0,
    totalActiveSchedules: 0,
    todayAvailableSlots: 0,
    fullyBookedDoctors: 0,
    pendingLeaveRequests: 0,
    scheduleConflictsCount: 0,
    upcomingHolidaysCount: 0,
  });
  const [calendarData, setCalendarData] = useState({ dates: [], holidays: [], doctors: [] });
  const [schedules, setSchedules] = useState([]);
  const [leaves, setLeaves] = useState([]);
  const [holidays, setHolidays] = useState([]);
  const [conflicts, setConflicts] = useState([]);

  const [loading, setLoading] = useState(true);
  const [calendarLoading, setCalendarLoading] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const [scheduleModal, setScheduleModal] = useState({ open: false, mode: "create", schedule: null });
  const [leaveModalOpen, setLeaveModalOpen] = useState(false);
  const [leaveForm, setLeaveForm] = useState({
    hospitalId: lockedHospitalId || "",
    doctorId: "",
    leaveType: "full_day",
    halfDayPeriod: "morning",
    startDate: hospitalDate(0),
    endDate: hospitalDate(0),
    reason: "",
  });
  const [reviewModal, setReviewModal] = useState({ open: false, leave: null, status: "approved", reviewNote: "" });
  const [holidayModalOpen, setHolidayModalOpen] = useState(false);
  const [holidayForm, setHolidayForm] = useState({
    hospitalId: lockedHospitalId || "",
    name: "",
    date: hospitalDate(1),
    holidayType: "hospital",
    isRecurringAnnual: false,
    description: "",
  });
  const [savingAction, setSavingAction] = useState(false);

  const effectiveHospitalId = lockedHospitalId || selectedHospitalId;

  const loadDirectoryOptions = useCallback(async () => {
    try {
      const data = await api("/schedules/booking-options");
      setHospitals(data.hospitals || []);
      setDepartments(data.departments || []);
      setDoctors(data.doctors || []);
    } catch (err) {
      setError(err.message);
    }
  }, []);

  const loadDashboardAndLists = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const hParam = effectiveHospitalId ? `hospitalId=${encodeURIComponent(effectiveHospitalId)}` : "";
      const schedParams = new URLSearchParams();
      if (effectiveHospitalId) schedParams.set("hospitalId", effectiveHospitalId);
      if (selectedDepartmentId) schedParams.set("departmentId", selectedDepartmentId);
      if (selectedDoctorId) schedParams.set("doctorId", selectedDoctorId);
      if (scheduleStatusFilter !== "all") schedParams.set("status", scheduleStatusFilter);

      const leaveParams = new URLSearchParams();
      if (effectiveHospitalId) leaveParams.set("hospitalId", effectiveHospitalId);
      if (selectedDoctorId) leaveParams.set("doctorId", selectedDoctorId);
      if (leaveStatusFilter !== "all") leaveParams.set("status", leaveStatusFilter);

      const [dashRes, schedRes, leaveRes, holidayRes, conflictRes] = await Promise.all([
        api(`/schedules/dashboard${hParam ? `?${hParam}` : ""}`),
        api(`/schedules?${schedParams.toString()}`),
        api(`/schedules/leaves?${leaveParams.toString()}`),
        api(`/schedules/holidays${hParam ? `?${hParam}` : ""}`),
        api(`/schedules/conflicts${hParam ? `?${hParam}` : ""}`),
      ]);

      setMetrics(dashRes.metrics || {});
      setSchedules(schedRes.schedules || []);
      setLeaves(leaveRes.leaves || []);
      setHolidays(holidayRes.holidays || []);
      setConflicts(conflictRes.conflicts || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [effectiveHospitalId, selectedDepartmentId, selectedDoctorId, scheduleStatusFilter, leaveStatusFilter]);

  const loadCalendar = useCallback(async () => {
    setCalendarLoading(true);
    try {
      const params = new URLSearchParams({
        view: calendarView,
        date: anchorDate,
      });
      if (effectiveHospitalId) params.set("hospitalId", effectiveHospitalId);
      if (selectedDepartmentId) params.set("departmentId", selectedDepartmentId);
      if (selectedDoctorId) params.set("doctorId", selectedDoctorId);
      const data = await api(`/schedules/calendar?${params.toString()}`);
      setCalendarData(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setCalendarLoading(false);
    }
  }, [calendarView, anchorDate, effectiveHospitalId, selectedDepartmentId, selectedDoctorId]);

  useEffect(() => {
    loadDirectoryOptions();
  }, [loadDirectoryOptions]);

  useEffect(() => {
    loadDashboardAndLists();
  }, [loadDashboardAndLists]);

  useEffect(() => {
    loadCalendar();
  }, [loadCalendar]);

  const filteredDepartments = useMemo(() => {
    if (!effectiveHospitalId) return departments;
    return departments.filter((d) => (d.hospital?._id || d.hospital) === effectiveHospitalId);
  }, [departments, effectiveHospitalId]);

  const filteredDoctors = useMemo(() => {
    return doctors.filter((doc) => {
      const hId = doc.hospital?._id || doc.hospital;
      const dId = doc.department?._id || doc.department;
      if (effectiveHospitalId && hId !== effectiveHospitalId) return false;
      if (selectedDepartmentId && dId !== selectedDepartmentId) return false;
      return true;
    });
  }, [doctors, effectiveHospitalId, selectedDepartmentId]);

  const departmentCalendarRows = useMemo(() => {
    const groups = new Map();
    for (const row of calendarData.doctors || []) {
      const deptKey = row.doctor.departmentId || "unassigned";
      const deptName = row.doctor.departmentName || "General Practice";
      if (!groups.has(deptKey)) {
        groups.set(deptKey, {
          departmentId: deptKey,
          departmentName: deptName,
          hospitalName: row.doctor.hospitalName,
          doctorsCount: 0,
          daysByDate: {},
        });
      }
      const group = groups.get(deptKey);
      group.doctorsCount += 1;
      for (const cell of row.days) {
        if (!group.daysByDate[cell.date]) {
          group.daysByDate[cell.date] = { date: cell.date, availableSlots: 0, bookedSlots: 0, activeDoctors: 0, onLeaveDoctors: 0, holiday: Boolean(cell.holiday) };
        }
        const bucket = group.daysByDate[cell.date];
        bucket.availableSlots += cell.availableSlots;
        bucket.bookedSlots += cell.bookedSlots;
        if (cell.availableSlots > 0) bucket.activeDoctors += 1;
        if (cell.status === "on_leave") bucket.onLeaveDoctors += 1;
        if (cell.holiday) bucket.holiday = true;
      }
    }
    return [...groups.values()];
  }, [calendarData.doctors]);

  const refreshAll = async () => {
    await Promise.all([loadDashboardAndLists(), loadCalendar()]);
  };

  const handleToggleScheduleStatus = async (schedule) => {
    const nextStatus = schedule.status === "active" ? "suspended" : "active";
    setError("");
    setNotice("");
    try {
      await api(`/schedules/${encodeURIComponent(schedule._id)}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status: nextStatus }),
      });
      setNotice(`Schedule ${nextStatus === "active" ? "activated" : "suspended"} for ${schedule.doctorId?.name || "clinician"}.`);
      await refreshAll();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDeleteSchedule = async (schedule) => {
    if (!window.confirm(`Delete schedule for ${schedule.doctorId?.name || "this doctor"}?`)) return;
    setError("");
    setNotice("");
    try {
      await api(`/schedules/${encodeURIComponent(schedule._id)}`, { method: "DELETE" });
      setNotice("Doctor schedule removed.");
      await refreshAll();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleCreateLeave = async (event) => {
    event.preventDefault();
    setSavingAction(true);
    setError("");
    setNotice("");
    try {
      await api("/schedules/leaves", {
        method: "POST",
        body: JSON.stringify({
          ...(lockedHospitalId ? {} : { hospitalId: leaveForm.hospitalId || effectiveHospitalId || undefined }),
          doctorId: leaveForm.doctorId,
          leaveType: leaveForm.leaveType,
          halfDayPeriod: leaveForm.leaveType === "half_day" ? leaveForm.halfDayPeriod : null,
          startDate: leaveForm.startDate,
          endDate: leaveForm.endDate,
          reason: leaveForm.reason,
        }),
      });
      setLeaveModalOpen(false);
      setNotice("Doctor leave recorded and affected appointment slots marked unavailable.");
      await refreshAll();
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingAction(false);
    }
  };

  const handleReviewLeave = async (event) => {
    event.preventDefault();
    if (!reviewModal.leave) return;
    setSavingAction(true);
    setError("");
    setNotice("");
    try {
      const res = await api(`/schedules/leaves/${encodeURIComponent(reviewModal.leave._id)}/review`, {
        method: "PATCH",
        body: JSON.stringify({
          status: reviewModal.status,
          reviewNote: reviewModal.reviewNote,
        }),
      });
      const warn = res.conflictingAppointmentsCount > 0
        ? ` Note: ${res.conflictingAppointmentsCount} existing appointment(s) overlap these dates.`
        : "";
      setNotice(`Leave request ${reviewModal.status}.${warn}`);
      setReviewModal({ open: false, leave: null, status: "approved", reviewNote: "" });
      await refreshAll();
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingAction(false);
    }
  };

  const handleCreateHoliday = async (event) => {
    event.preventDefault();
    setSavingAction(true);
    setError("");
    setNotice("");
    try {
      const hospId = lockedHospitalId || holidayForm.hospitalId || effectiveHospitalId || hospitals[0]?._id;
      await api("/schedules/holidays", {
        method: "POST",
        body: JSON.stringify({
          ...(lockedHospitalId ? {} : { hospitalId: hospId }),
          name: holidayForm.name,
          date: holidayForm.date,
          holidayType: holidayForm.holidayType,
          isRecurringAnnual: holidayForm.isRecurringAnnual,
          description: holidayForm.description,
        }),
      });
      setHolidayModalOpen(false);
      setHolidayForm((current) => ({ ...current, name: "", description: "" }));
      setNotice("Hospital holiday added. All appointment slots on this date are now unavailable.");
      await refreshAll();
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingAction(false);
    }
  };

  const handleDeleteHoliday = async (holiday) => {
    if (!window.confirm(`Remove holiday "${holiday.name}"?`)) return;
    setError("");
    setNotice("");
    try {
      await api(`/schedules/holidays/${encodeURIComponent(holiday._id)}`, { method: "DELETE" });
      setNotice("Hospital holiday removed.");
      await refreshAll();
    } catch (err) {
      setError(err.message);
    }
  };

  const shiftCalendarAnchor = (direction) => {
    const step = calendarView === "daily" ? 1 : calendarView === "monthly" ? 30 : 7;
    setAnchorDate((prev) => shiftIsoDate(prev, direction * step));
  };

  return (
    <div className="sched-page">
      <div className="sched-toolbar">
        <div className="sched-filter-row">
          {isPlatformAdmin ? (
            <label className="sched-filter-field">
              Hospital
              <select
                value={selectedHospitalId}
                onChange={(e) => {
                  setSelectedHospitalId(e.target.value);
                  setSelectedDepartmentId("");
                  setSelectedDoctorId("");
                }}
              >
                <option value="">All hospitals</option>
                {hospitals.map((h) => (
                  <option key={h._id} value={h._id}>{h.name}</option>
                ))}
              </select>
            </label>
          ) : (
            <div className="sched-hospital-lock">
              <small>Assigned hospital</small>
              <strong>{hospitals.find((h) => h._id === lockedHospitalId)?.name || "Your hospital"}</strong>
            </div>
          )}

          <label className="sched-filter-field">
            Department
            <select
              value={selectedDepartmentId}
              onChange={(e) => {
                setSelectedDepartmentId(e.target.value);
                setSelectedDoctorId("");
              }}
            >
              <option value="">All departments</option>
              {filteredDepartments.map((d) => (
                <option key={d._id} value={d._id}>{d.name}</option>
              ))}
            </select>
          </label>

          <label className="sched-filter-field">
            Doctor
            <select
              value={selectedDoctorId}
              onChange={(e) => setSelectedDoctorId(e.target.value)}
            >
              <option value="">All doctors</option>
              {filteredDoctors.map((doc) => (
                <option key={doc._id} value={doc._id}>{doc.name}</option>
              ))}
            </select>
          </label>
        </div>

        <div className="sched-action-group">
          <button
            type="button"
            className="button button-outline"
            onClick={() => {
              setLeaveForm((c) => ({
                ...c,
                hospitalId: effectiveHospitalId || hospitals[0]?._id || "",
                doctorId: selectedDoctorId || filteredDoctors[0]?._id || "",
              }));
              setLeaveModalOpen(true);
            }}
          >
            + Record Leave
          </button>
          <button
            type="button"
            className="button button-outline"
            onClick={() => {
              setHolidayForm((c) => ({ ...c, hospitalId: effectiveHospitalId || hospitals[0]?._id || "" }));
              setHolidayModalOpen(true);
            }}
          >
            + Add Holiday
          </button>
          <button
            type="button"
            className="button button-primary"
            onClick={() => setScheduleModal({ open: true, mode: "create", schedule: null })}
          >
            + Create Schedule
          </button>
        </div>
      </div>

      <section className="sched-kpi-grid" aria-label="Schedule metrics">
        <article className="sched-kpi-card">
          <span>Total Doctors</span>
          <strong className="tabular-nums">{metrics.totalDoctors ?? 0}</strong>
          <small>Approved active clinicians</small>
        </article>
        <article className="sched-kpi-card">
          <span>Available Doctors Today</span>
          <strong className="tabular-nums">{metrics.availableDoctorsToday ?? 0}</strong>
          <small>With open slots today</small>
        </article>
        <article className="sched-kpi-card">
          <span>Doctors on Leave</span>
          <strong className="tabular-nums">{metrics.doctorsOnLeave ?? 0}</strong>
          <small>{metrics.pendingLeaveRequests ?? 0} pending requests</small>
        </article>
        <article className="sched-kpi-card">
          <span>Total Active Schedules</span>
          <strong className="tabular-nums">{metrics.totalActiveSchedules ?? 0}</strong>
          <small>Configured clinical rosters</small>
        </article>
        <article className="sched-kpi-card">
          <span>Today&apos;s Available Slots</span>
          <strong className="tabular-nums">{metrics.todayAvailableSlots ?? 0}</strong>
          <small>Ready for patient booking</small>
        </article>
        <article className="sched-kpi-card">
          <span>Fully Booked Doctors</span>
          <strong className="tabular-nums">{metrics.fullyBookedDoctors ?? 0}</strong>
          <small>Zero remaining slots today</small>
        </article>
      </section>

      {conflicts.length > 0 && (
        <div className="sched-conflict-banner" role="status">
          <div>
            <strong>{conflicts.length} scheduling conflict{conflicts.length === 1 ? "" : "s"} detected</strong>
            <p>
              {conflicts.slice(0, 2).map((c) => (c.type === "overlapping_schedule"
                ? `${c.doctorName}: overlapping ${c.scheduleA.scheduleType} & ${c.scheduleB.scheduleType} on ${c.sharedDays.join(", ")}`
                : `${c.doctorName}: ${c.affectedAppointmentsCount} booked appointment(s) during approved leave (${c.startDate}–${c.endDate})`)).join(" · ")}
            </p>
          </div>
          <button type="button" className="subtle-button" onClick={() => setActiveTab("conflicts")}>Inspect conflicts</button>
        </div>
      )}

      {notice && <p className="success-banner" role="status">{notice}</p>}
      {error && <p className="inline-error" role="alert">{error}</p>}

      <div className="sched-tabs" role="tablist" aria-label="Schedule sections">
        {[
          { id: "calendar", label: "Schedule Calendar" },
          { id: "schedules", label: `Doctor Schedules (${schedules.length})` },
          { id: "leaves", label: `Leave Management (${leaves.length})` },
          { id: "holidays", label: `Hospital Holidays (${holidays.length})` },
          ...(conflicts.length > 0 ? [{ id: "conflicts", label: `Conflicts (${conflicts.length})` }] : []),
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
            <div className="sched-segmented" role="group" aria-label="Calendar timeframe">
              {["daily", "weekly", "monthly"].map((v) => (
                <button
                  key={v}
                  type="button"
                  className={calendarView === v ? "active" : ""}
                  onClick={() => setCalendarView(v)}
                >
                  {v.charAt(0).toUpperCase() + v.slice(1)} View
                </button>
              ))}
            </div>

            <div className="sched-segmented" role="group" aria-label="Calendar grouping">
              <button
                type="button"
                className={calendarGrouping === "doctor" ? "active" : ""}
                onClick={() => setCalendarGrouping("doctor")}
              >
                Doctor-wise
              </button>
              <button
                type="button"
                className={calendarGrouping === "department" ? "active" : ""}
                onClick={() => setCalendarGrouping("department")}
              >
                Department-wise
              </button>
            </div>

            <div className="sched-date-nav">
              <button type="button" className="subtle-button" onClick={() => shiftCalendarAnchor(-1)}>Prev</button>
              <input
                type="date"
                aria-label="Calendar date"
                value={anchorDate}
                onChange={(e) => e.target.value && setAnchorDate(e.target.value)}
              />
              <button type="button" className="subtle-button" onClick={() => setAnchorDate(hospitalDate(0))}>Today</button>
              <button type="button" className="subtle-button" onClick={() => shiftCalendarAnchor(1)}>Next</button>
            </div>
          </div>

          <div className="sched-legend" aria-label="Schedule status legend">
            <span className="sched-legend-item"><i className="sched-swatch sched-cell-available" />Available</span>
            <span className="sched-legend-item"><i className="sched-swatch sched-cell-partial" />Partially booked</span>
            <span className="sched-legend-item"><i className="sched-swatch sched-cell-full" />Fully booked</span>
            <span className="sched-legend-item"><i className="sched-swatch sched-cell-leave" />On leave</span>
            <span className="sched-legend-item"><i className="sched-swatch sched-cell-half-leave" />Half-day leave</span>
            <span className="sched-legend-item"><i className="sched-swatch sched-cell-holiday" />Holiday</span>
            <span className="sched-legend-item"><i className="sched-swatch sched-cell-off" />Off duty</span>
          </div>

          {calendarLoading ? (
            <div className="loading-line">Loading schedule calendar…</div>
          ) : calendarGrouping === "doctor" ? (
            calendarData.doctors?.length > 0 ? (
              <div className="sched-calendar-scroll">
                <table className="sched-calendar-table">
                  <thead>
                    <tr>
                      <th className="sched-sticky-col">Clinician</th>
                      {(calendarData.dates || []).map((dateStr) => {
                        const label = formatDayShort(dateStr);
                        return (
                          <th key={dateStr} className="tabular-nums">
                            <span>{label.weekday}</span>
                            <small>{label.dayMonth}</small>
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody>
                    {calendarData.doctors.map((row) => (
                      <tr key={row.doctor.id}>
                        <td className="sched-sticky-col">
                          <strong>{row.doctor.name}</strong>
                          <small>{row.doctor.departmentName || row.doctor.speciality}{isPlatformAdmin && row.doctor.hospitalName ? ` · ${row.doctor.hospitalName}` : ""}</small>
                        </td>
                        {row.days.map((cell) => {
                          const meta = CALENDAR_CELL_STATUS[cell.status] || CALENDAR_CELL_STATUS.off_duty;
                          return (
                            <td key={cell.date}>
                              <div className={`sched-cal-cell ${meta.className}`} title={cell.blockReason || meta.label}>
                                <span className="sched-cal-status">{meta.label}</span>
                                {cell.totalSlots > 0 && cell.status !== "holiday" && cell.status !== "on_leave" ? (
                                  <small className="tabular-nums">{cell.availableSlots}/{cell.totalSlots} open</small>
                                ) : cell.holiday ? (
                                  <small>{cell.holiday.name}</small>
                                ) : null}
                              </div>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="empty-state"><strong>No doctors matched your filters</strong><p>Adjust hospital, department, or doctor filters to view schedules.</p></div>
            )
          ) : (
            departmentCalendarRows.length > 0 ? (
              <div className="sched-calendar-scroll">
                <table className="sched-calendar-table">
                  <thead>
                    <tr>
                      <th className="sched-sticky-col">Department</th>
                      {(calendarData.dates || []).map((dateStr) => {
                        const label = formatDayShort(dateStr);
                        return (
                          <th key={dateStr} className="tabular-nums">
                            <span>{label.weekday}</span>
                            <small>{label.dayMonth}</small>
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody>
                    {departmentCalendarRows.map((dept) => (
                      <tr key={dept.departmentId}>
                        <td className="sched-sticky-col">
                          <strong>{dept.departmentName}</strong>
                          <small className="tabular-nums">{dept.doctorsCount} doctor{dept.doctorsCount === 1 ? "" : "s"}{isPlatformAdmin && dept.hospitalName ? ` · ${dept.hospitalName}` : ""}</small>
                        </td>
                        {(calendarData.dates || []).map((dateStr) => {
                          const cell = dept.daysByDate[dateStr];
                          const cls = cell?.holiday
                            ? "sched-cell-holiday"
                            : cell?.availableSlots > 0
                              ? "sched-cell-available"
                              : cell?.bookedSlots > 0
                                ? "sched-cell-full"
                                : "sched-cell-off";
                          return (
                            <td key={dateStr}>
                              <div className={`sched-cal-cell ${cls}`}>
                                <span className="sched-cal-status tabular-nums">
                                  {cell?.holiday ? "Holiday" : `${cell?.availableSlots || 0} open slots`}
                                </span>
                                <small className="tabular-nums">{cell?.activeDoctors || 0} active · {cell?.onLeaveDoctors || 0} leave</small>
                              </div>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="empty-state"><strong>No department schedules available</strong><p>Create schedules for hospital departments to populate this calendar.</p></div>
            )
          )}
        </section>
      )}

      {activeTab === "schedules" && (
        <section className="sched-panel">
          <div className="sched-panel-header">
            <div>
              <h2>Configured Doctor Schedules</h2>
              <p>Recurring weekly shifts, break windows, slot durations, and consultation fees.</p>
            </div>
            <label className="sched-inline-select">
              Status
              <select value={scheduleStatusFilter} onChange={(e) => setScheduleStatusFilter(e.target.value)}>
                <option value="all">All statuses</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
                <option value="suspended">Suspended</option>
                <option value="expired">Expired</option>
              </select>
            </label>
          </div>

          {loading ? (
            <div className="loading-line">Loading doctor schedules…</div>
          ) : schedules.length > 0 ? (
            <div className="sched-table-wrap">
              <table className="sched-table">
                <thead>
                  <tr>
                    <th>Doctor</th>
                    <th>Hospital &amp; Department</th>
                    <th>Type &amp; Working Days</th>
                    <th>Hours &amp; Break</th>
                    <th>Slot &amp; Fee</th>
                    <th>Effective Dates</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {schedules.map((sch) => (
                    <tr key={sch._id}>
                      <td>
                        <strong>{sch.doctorId?.name || "Doctor"}</strong>
                        <small>{sch.doctorId?.speciality || ""}</small>
                      </td>
                      <td>
                        <strong>{sch.hospitalId?.name || "Hospital"}</strong>
                        <small>{sch.departmentId?.name || "Department"}</small>
                      </td>
                      <td>
                        <strong>{SCHEDULE_TYPE_MAP[sch.scheduleType] || sch.scheduleType}</strong>
                        <small>{(sch.workingDays || []).map((d) => WORKING_DAY_SHORT_MAP[d] || d).join(", ")}</small>
                      </td>
                      <td className="tabular-nums">
                        <strong>{sch.startTime} – {sch.endTime}</strong>
                        <small>{sch.breakStartTime && sch.breakEndTime ? `Break ${sch.breakStartTime}–${sch.breakEndTime}` : "No break"}</small>
                      </td>
                      <td className="tabular-nums">
                        <strong>{sch.slotDuration} min</strong>
                        <small>₹{sch.consultationFee}</small>
                      </td>
                      <td className="tabular-nums">
                        <strong>{String(sch.effectiveStartDate).slice(0, 10)}</strong>
                        <small>{sch.effectiveEndDate ? `to ${String(sch.effectiveEndDate).slice(0, 10)}` : "Ongoing"}</small>
                      </td>
                      <td>
                        <span className={`sched-status-badge sched-status-${sch.status}`}>{sch.status}</span>
                      </td>
                      <td>
                        <div className="sched-row-actions">
                          <button
                            type="button"
                            className="subtle-button"
                            onClick={() => setScheduleModal({ open: true, mode: "edit", schedule: sch })}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="subtle-button"
                            onClick={() => handleToggleScheduleStatus(sch)}
                          >
                            {sch.status === "active" ? "Suspend" : "Activate"}
                          </button>
                          <button
                            type="button"
                            className="subtle-button sched-btn-danger"
                            onClick={() => handleDeleteSchedule(sch)}
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="empty-state">
              <strong>No doctor schedules configured yet</strong>
              <p>Create a schedule to automatically generate appointment slots for patients.</p>
              <button type="button" className="button button-primary" onClick={() => setScheduleModal({ open: true, mode: "create", schedule: null })}>
                + Create First Schedule
              </button>
            </div>
          )}
        </section>
      )}

      {activeTab === "leaves" && (
        <section className="sched-panel">
          <div className="sched-panel-header">
            <div>
              <h2>Doctor Leave Management</h2>
              <p>Review doctor leave requests. Approved leave automatically blocks affected appointment slots.</p>
            </div>
            <label className="sched-inline-select">
              Status
              <select value={leaveStatusFilter} onChange={(e) => setLeaveStatusFilter(e.target.value)}>
                <option value="all">All requests</option>
                <option value="pending">Pending</option>
                <option value="approved">Approved</option>
                <option value="rejected">Rejected</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </label>
          </div>

          {leaves.length > 0 ? (
            <div className="sched-table-wrap">
              <table className="sched-table">
                <thead>
                  <tr>
                    <th>Doctor</th>
                    <th>Hospital &amp; Dept</th>
                    <th>Leave Type</th>
                    <th>Dates</th>
                    <th>Reason</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {leaves.map((leave) => (
                    <tr key={leave._id}>
                      <td>
                        <strong>{leave.doctorId?.name || "Doctor"}</strong>
                        <small>{leave.doctorId?.speciality || ""}</small>
                      </td>
                      <td>
                        <strong>{leave.hospitalId?.name || "Hospital"}</strong>
                        <small>{leave.departmentId?.name || ""}</small>
                      </td>
                      <td>
                        <strong>{LEAVE_TYPE_MAP[leave.leaveType] || leave.leaveType}</strong>
                        {leave.halfDayPeriod && <small>{leave.halfDayPeriod} shift</small>}
                      </td>
                      <td className="tabular-nums">
                        <strong>{String(leave.startDate).slice(0, 10)}</strong>
                        <small>to {String(leave.endDate).slice(0, 10)}</small>
                      </td>
                      <td>
                        <span>{leave.reason}</span>
                        {leave.reviewNote && <small className="sched-review-note">Note: {leave.reviewNote}</small>}
                      </td>
                      <td>
                        <span className={`sched-status-badge sched-status-${leave.status}`}>{leave.status}</span>
                      </td>
                      <td>
                        {leave.status === "pending" ? (
                          <div className="sched-row-actions">
                            <button
                              type="button"
                              className="subtle-button"
                              onClick={() => setReviewModal({ open: true, leave, status: "approved", reviewNote: "" })}
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              className="subtle-button sched-btn-danger"
                              onClick={() => setReviewModal({ open: true, leave, status: "rejected", reviewNote: "" })}
                            >
                              Reject
                            </button>
                          </div>
                        ) : (
                          <span className="muted-copy">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="empty-state"><strong>No leave requests found</strong><p>Leave requests submitted by clinicians or admins will appear here.</p></div>
          )}
        </section>
      )}

      {activeTab === "holidays" && (
        <section className="sched-panel">
          <div className="sched-panel-header">
            <div>
              <h2>Hospital Holiday Calendar</h2>
              <p>Hospital holidays automatically mark all doctor slots on that date as unavailable.</p>
            </div>
            <button
              type="button"
              className="button button-primary"
              onClick={() => {
                setHolidayForm((c) => ({ ...c, hospitalId: effectiveHospitalId || hospitals[0]?._id || "" }));
                setHolidayModalOpen(true);
              }}
            >
              + Add Holiday
            </button>
          </div>

          {holidays.length > 0 ? (
            <div className="sched-table-wrap">
              <table className="sched-table">
                <thead>
                  <tr>
                    <th>Holiday Name</th>
                    <th>Hospital</th>
                    <th>Date</th>
                    <th>Type</th>
                    <th>Recurring</th>
                    <th>Description</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {holidays.map((holiday) => (
                    <tr key={holiday._id}>
                      <td><strong>{holiday.name}</strong></td>
                      <td>{holiday.hospitalId?.name || "Hospital"}</td>
                      <td className="tabular-nums"><strong>{String(holiday.date).slice(0, 10)}</strong></td>
                      <td>{HOLIDAY_TYPE_MAP[holiday.holidayType] || holiday.holidayType}</td>
                      <td>{holiday.isRecurringAnnual ? "Annual" : "One-time"}</td>
                      <td>{holiday.description || "—"}</td>
                      <td>
                        <button type="button" className="subtle-button sched-btn-danger" onClick={() => handleDeleteHoliday(holiday)}>
                          Remove
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="empty-state"><strong>No holidays configured</strong><p>Add public holidays or hospital closures to block bookings automatically.</p></div>
          )}
        </section>
      )}

      {activeTab === "conflicts" && (
        <section className="sched-panel">
          <div className="sched-panel-header">
            <div>
              <h2>Scheduling Conflicts Monitor</h2>
              <p>Review overlapping active schedules or approved leaves overlapping booked visits.</p>
            </div>
          </div>
          {conflicts.length > 0 ? (
            <div className="sched-table-wrap">
              <table className="sched-table">
                <thead>
                  <tr>
                    <th>Conflict Type</th>
                    <th>Clinician</th>
                    <th>Hospital</th>
                    <th>Details</th>
                  </tr>
                </thead>
                <tbody>
                  {conflicts.map((item, idx) => (
                    <tr key={`${item.doctorId}-${idx}`}>
                      <td><strong>{item.type === "overlapping_schedule" ? "Overlapping Schedules" : "Leave vs Appointments"}</strong></td>
                      <td>{item.doctorName}</td>
                      <td>{item.hospitalName || "—"}</td>
                      <td>
                        {item.type === "overlapping_schedule"
                          ? `${item.scheduleA.scheduleType} (${item.scheduleA.startTime}–${item.scheduleA.endTime}) overlaps ${item.scheduleB.scheduleType} (${item.scheduleB.startTime}–${item.scheduleB.endTime}) on ${item.sharedDays.join(", ")}`
                          : `${item.affectedAppointmentsCount} booked visit(s) between ${item.startDate} and ${item.endDate} (${item.leaveType})`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="empty-state"><strong>No conflicts detected</strong><p>All active schedules and approved leaves are conflict-free.</p></div>
          )}
        </section>
      )}

      <ScheduleFormModal
        open={scheduleModal.open}
        mode={scheduleModal.mode}
        initialSchedule={scheduleModal.schedule}
        hospitals={hospitals}
        departments={departments}
        doctors={doctors}
        lockedHospitalId={lockedHospitalId}
        onClose={() => setScheduleModal({ open: false, mode: "create", schedule: null })}
        onSaved={async () => {
          setNotice(scheduleModal.mode === "edit" ? "Doctor schedule updated." : "Doctor schedule created and slots generated.");
          await refreshAll();
        }}
      />

      {leaveModalOpen && (
        <div className="sched-modal-backdrop" role="dialog" aria-modal="true" aria-label="Record doctor leave">
          <div className="sched-modal sched-modal-sm">
            <div className="sched-modal-head">
              <div>
                <h2>Record Doctor Leave</h2>
                <p>Affected slots are immediately made unavailable upon approval.</p>
              </div>
              <button type="button" className="subtle-button" onClick={() => setLeaveModalOpen(false)}>Close</button>
            </div>
            <form className="sched-modal-form" onSubmit={handleCreateLeave}>
              <label>
                Doctor
                <select
                  value={leaveForm.doctorId}
                  onChange={(e) => setLeaveForm({ ...leaveForm, doctorId: e.target.value })}
                  required
                >
                  <option value="">Select doctor</option>
                  {filteredDoctors.map((doc) => (
                    <option key={doc._id} value={doc._id}>{doc.name} ({doc.speciality})</option>
                  ))}
                </select>
              </label>
              <div className="sched-form-grid">
                <label>
                  Leave Type
                  <select
                    value={leaveForm.leaveType}
                    onChange={(e) => setLeaveForm({ ...leaveForm, leaveType: e.target.value })}
                  >
                    {LEAVE_TYPES.map((lt) => (
                      <option key={lt.value} value={lt.value}>{lt.label}</option>
                    ))}
                  </select>
                </label>
                {leaveForm.leaveType === "half_day" && (
                  <label>
                    Half-Day Period
                    <select
                      value={leaveForm.halfDayPeriod}
                      onChange={(e) => setLeaveForm({ ...leaveForm, halfDayPeriod: e.target.value })}
                    >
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
                  value={leaveForm.reason}
                  placeholder="Clinical conference, personal leave, or emergency coverage"
                  onChange={(e) => setLeaveForm({ ...leaveForm, reason: e.target.value })}
                  required
                />
              </label>
              <div className="sched-modal-actions">
                <button type="button" className="button button-outline" onClick={() => setLeaveModalOpen(false)}>Cancel</button>
                <button type="submit" className="button button-primary" disabled={savingAction}>
                  {savingAction ? "Saving…" : "Approve & Apply Leave"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {reviewModal.open && reviewModal.leave && (
        <div className="sched-modal-backdrop" role="dialog" aria-modal="true" aria-label="Review leave request">
          <div className="sched-modal sched-modal-sm">
            <div className="sched-modal-head">
              <div>
                <h2>{reviewModal.status === "approved" ? "Approve Leave Request" : "Reject Leave Request"}</h2>
                <p>{reviewModal.leave.doctorId?.name} · {String(reviewModal.leave.startDate).slice(0, 10)} to {String(reviewModal.leave.endDate).slice(0, 10)}</p>
              </div>
              <button type="button" className="subtle-button" onClick={() => setReviewModal({ open: false, leave: null, status: "approved", reviewNote: "" })}>Close</button>
            </div>
            <form className="sched-modal-form" onSubmit={handleReviewLeave}>
              <label>
                Review Note (optional)
                <textarea
                  rows="3"
                  maxLength="500"
                  value={reviewModal.reviewNote}
                  placeholder="Optional note visible to the clinician"
                  onChange={(e) => setReviewModal({ ...reviewModal, reviewNote: e.target.value })}
                />
              </label>
              <div className="sched-modal-actions">
                <button type="button" className="button button-outline" onClick={() => setReviewModal({ open: false, leave: null, status: "approved", reviewNote: "" })}>Cancel</button>
                <button type="submit" className="button button-primary" disabled={savingAction}>
                  {savingAction ? "Processing…" : reviewModal.status === "approved" ? "Confirm Approval" : "Confirm Rejection"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {holidayModalOpen && (
        <div className="sched-modal-backdrop" role="dialog" aria-modal="true" aria-label="Add hospital holiday">
          <div className="sched-modal sched-modal-sm">
            <div className="sched-modal-head">
              <div>
                <h2>Add Hospital Holiday</h2>
                <p>All scheduled doctor slots on this date become unavailable automatically.</p>
              </div>
              <button type="button" className="subtle-button" onClick={() => setHolidayModalOpen(false)}>Close</button>
            </div>
            <form className="sched-modal-form" onSubmit={handleCreateHoliday}>
              {isPlatformAdmin && (
                <label>
                  Hospital
                  <select
                    value={holidayForm.hospitalId}
                    onChange={(e) => setHolidayForm({ ...holidayForm, hospitalId: e.target.value })}
                    required
                  >
                    <option value="">Select hospital</option>
                    {hospitals.map((h) => (
                      <option key={h._id} value={h._id}>{h.name}</option>
                    ))}
                  </select>
                </label>
              )}
              <label>
                Holiday Name
                <input
                  type="text"
                  minLength="2"
                  maxLength="120"
                  placeholder="Republic Day / Annual Maintenance"
                  value={holidayForm.name}
                  onChange={(e) => setHolidayForm({ ...holidayForm, name: e.target.value })}
                  required
                />
              </label>
              <div className="sched-form-grid">
                <label>
                  Date
                  <input
                    type="date"
                    value={holidayForm.date}
                    onChange={(e) => setHolidayForm({ ...holidayForm, date: e.target.value })}
                    required
                  />
                </label>
                <label>
                  Holiday Type
                  <select
                    value={holidayForm.holidayType}
                    onChange={(e) => setHolidayForm({ ...holidayForm, holidayType: e.target.value })}
                  >
                    {HOLIDAY_TYPES.map((ht) => (
                      <option key={ht.value} value={ht.value}>{ht.label}</option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="sched-checkbox-row">
                <input
                  type="checkbox"
                  checked={holidayForm.isRecurringAnnual}
                  onChange={(e) => setHolidayForm({ ...holidayForm, isRecurringAnnual: e.target.checked })}
                />
                Recurring annual holiday
              </label>
              <label>
                Description (optional)
                <textarea
                  rows="2"
                  maxLength="500"
                  value={holidayForm.description}
                  onChange={(e) => setHolidayForm({ ...holidayForm, description: e.target.value })}
                />
              </label>
              <div className="sched-modal-actions">
                <button type="button" className="button button-outline" onClick={() => setHolidayModalOpen(false)}>Cancel</button>
                <button type="submit" className="button button-primary" disabled={savingAction}>
                  {savingAction ? "Saving…" : "Save Holiday"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

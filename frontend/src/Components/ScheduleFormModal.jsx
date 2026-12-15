import { useEffect, useMemo, useState } from "react";
import { api, hospitalDate } from "../api/client";
import {
  previewSlotCount,
  SCHEDULE_STATUSES,
  SCHEDULE_TYPES,
  SLOT_DURATIONS,
  WORKING_DAYS,
} from "../constants/schedules";

export default function ScheduleFormModal({
  open,
  mode = "create",
  initialSchedule = null,
  hospitals = [],
  departments = [],
  doctors = [],
  lockedHospitalId = "",
  onClose,
  onSaved,
}) {
  const today = hospitalDate(0);
  const [form, setForm] = useState({
    hospitalId: "",
    departmentId: "",
    doctorId: "",
    scheduleType: "regular",
    workingDays: ["monday", "tuesday", "wednesday", "thursday", "friday"],
    startTime: "09:00",
    endTime: "17:00",
    breakStartTime: "13:00",
    breakEndTime: "14:00",
    slotDuration: 15,
    consultationFee: 500,
    effectiveStartDate: today,
    effectiveEndDate: "",
    status: "active",
    notes: "",
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [conflicts, setConflicts] = useState([]);

  useEffect(() => {
    if (!open) return;
    setError("");
    setConflicts([]);

    if (mode === "edit" && initialSchedule) {
      setForm({
        hospitalId: initialSchedule.hospitalId?._id || initialSchedule.hospitalId || lockedHospitalId || "",
        departmentId: initialSchedule.departmentId?._id || initialSchedule.departmentId || "",
        doctorId: initialSchedule.doctorId?._id || initialSchedule.doctorId || "",
        scheduleType: initialSchedule.scheduleType || "regular",
        workingDays: initialSchedule.workingDays || [],
        startTime: initialSchedule.startTime || "09:00",
        endTime: initialSchedule.endTime || "17:00",
        breakStartTime: initialSchedule.breakStartTime || "",
        breakEndTime: initialSchedule.breakEndTime || "",
        slotDuration: initialSchedule.slotDuration || 15,
        consultationFee: initialSchedule.consultationFee ?? 500,
        effectiveStartDate: initialSchedule.effectiveStartDate ? String(initialSchedule.effectiveStartDate).slice(0, 10) : today,
        effectiveEndDate: initialSchedule.effectiveEndDate ? String(initialSchedule.effectiveEndDate).slice(0, 10) : "",
        status: initialSchedule.status || "active",
        notes: initialSchedule.notes || "",
      });
    } else {
      const defaultHospId = lockedHospitalId || hospitals[0]?._id || "";
      const defaultDept = departments.find((d) => (d.hospital?._id || d.hospital) === defaultHospId);
      const defaultDoc = doctors.find((doc) => (doc.hospital?._id || doc.hospital) === defaultHospId
        && (!defaultDept || (doc.department?._id || doc.department) === defaultDept._id));
      setForm({
        hospitalId: defaultHospId,
        departmentId: defaultDept?._id || "",
        doctorId: defaultDoc?._id || "",
        scheduleType: "regular",
        workingDays: ["monday", "tuesday", "wednesday", "thursday", "friday"],
        startTime: "09:00",
        endTime: "17:00",
        breakStartTime: "13:00",
        breakEndTime: "14:00",
        slotDuration: 15,
        consultationFee: defaultDoc?.consultationFee ?? defaultDoc?.fees ?? 500,
        effectiveStartDate: today,
        effectiveEndDate: "",
        status: "active",
        notes: "",
      });
    }
  }, [open, mode, initialSchedule, lockedHospitalId, hospitals, departments, doctors, today]);

  const filteredDepartments = useMemo(() => {
    if (!form.hospitalId) return departments;
    return departments.filter((dept) => (dept.hospital?._id || dept.hospital) === form.hospitalId);
  }, [departments, form.hospitalId]);

  const filteredDoctors = useMemo(() => {
    return doctors.filter((doc) => {
      const docHosp = doc.hospital?._id || doc.hospital;
      const docDept = doc.department?._id || doc.department;
      if (form.hospitalId && docHosp !== form.hospitalId) return false;
      if (form.departmentId && docDept && docDept !== form.departmentId) return false;
      return true;
    });
  }, [doctors, form.hospitalId, form.departmentId]);

  const slotEstimate = useMemo(() => previewSlotCount(form), [form]);

  if (!open) return null;

  const toggleDay = (dayValue) => {
    setForm((current) => {
      const exists = current.workingDays.includes(dayValue);
      return {
        ...current,
        workingDays: exists
          ? current.workingDays.filter((item) => item !== dayValue)
          : [...current.workingDays, dayValue],
      };
    });
  };

  const handleHospitalChange = (hospitalId) => {
    const nextDepts = departments.filter((d) => (d.hospital?._id || d.hospital) === hospitalId);
    const nextDeptId = nextDepts[0]?._id || "";
    const nextDocs = doctors.filter((doc) => (doc.hospital?._id || doc.hospital) === hospitalId
      && (!nextDeptId || (doc.department?._id || doc.department) === nextDeptId));
    const nextDoc = nextDocs[0] || null;
    setForm((current) => ({
      ...current,
      hospitalId,
      departmentId: nextDeptId,
      doctorId: nextDoc?._id || "",
      consultationFee: nextDoc ? (nextDoc.consultationFee ?? nextDoc.fees ?? current.consultationFee) : current.consultationFee,
    }));
  };

  const handleDepartmentChange = (departmentId) => {
    const nextDocs = doctors.filter((doc) => {
      const docHosp = doc.hospital?._id || doc.hospital;
      const docDept = doc.department?._id || doc.department;
      return (!form.hospitalId || docHosp === form.hospitalId) && (!departmentId || docDept === departmentId);
    });
    const nextDoc = nextDocs[0] || null;
    setForm((current) => ({
      ...current,
      departmentId,
      doctorId: nextDoc?._id || "",
      consultationFee: nextDoc ? (nextDoc.consultationFee ?? nextDoc.fees ?? current.consultationFee) : current.consultationFee,
    }));
  };

  const handleDoctorChange = (doctorId) => {
    const doc = doctors.find((d) => d._id === doctorId);
    setForm((current) => ({
      ...current,
      doctorId,
      departmentId: doc?.department?._id || doc?.department || current.departmentId,
      consultationFee: doc ? (doc.consultationFee ?? doc.fees ?? current.consultationFee) : current.consultationFee,
    }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");
    setConflicts([]);

    if (!form.hospitalId) {
      setError("Select a hospital.");
      return;
    }
    if (!form.departmentId) {
      setError("Select a department.");
      return;
    }
    if (!form.doctorId) {
      setError("Select a doctor.");
      return;
    }
    if (form.workingDays.length === 0) {
      setError("Select at least one working day.");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        ...(lockedHospitalId ? {} : { hospitalId: form.hospitalId }),
        departmentId: form.departmentId,
        doctorId: form.doctorId,
        scheduleType: form.scheduleType,
        workingDays: form.workingDays,
        startTime: form.startTime,
        endTime: form.endTime,
        breakStartTime: form.breakStartTime || "",
        breakEndTime: form.breakEndTime || "",
        slotDuration: Number(form.slotDuration),
        consultationFee: Number(form.consultationFee),
        effectiveStartDate: form.effectiveStartDate,
        effectiveEndDate: form.effectiveEndDate || null,
        status: form.status,
        notes: form.notes.trim(),
      };

      const data = mode === "edit" && initialSchedule?._id
        ? await api(`/schedules/${encodeURIComponent(initialSchedule._id)}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        })
        : await api("/schedules", {
          method: "POST",
          body: JSON.stringify(payload),
        });

      onSaved?.(data.schedule);
      onClose?.();
    } catch (requestError) {
      setError(requestError.message);
      setConflicts(requestError.details?.conflicts || []);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="sched-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="sched-modal-title">
      <div className="sched-modal">
        <div className="sched-modal-head">
          <div>
            <h2>{mode === "edit" ? "Edit Doctor Schedule" : "Create Doctor Schedule"}</h2>
            <p>Configure recurring weekly availability, break intervals, slot duration, and fee.</p>
          </div>
          <button type="button" className="subtle-button" onClick={onClose} aria-label="Close modal">Close</button>
        </div>

        <form className="sched-modal-form" onSubmit={handleSubmit}>
          <div className="sched-form-grid">
            <label>
              Hospital
              {lockedHospitalId ? (
                <input
                  value={hospitals.find((h) => h._id === lockedHospitalId)?.name || "Assigned hospital"}
                  disabled
                />
              ) : (
                <select
                  value={form.hospitalId}
                  disabled={mode === "edit"}
                  onChange={(e) => handleHospitalChange(e.target.value)}
                  required
                >
                  <option value="">Select hospital</option>
                  {hospitals.map((h) => (
                    <option key={h._id} value={h._id}>{h.name}</option>
                  ))}
                </select>
              )}
            </label>

            <label>
              Department
              <select
                value={form.departmentId}
                onChange={(e) => handleDepartmentChange(e.target.value)}
                required
              >
                <option value="">Select department</option>
                {filteredDepartments.map((d) => (
                  <option key={d._id} value={d._id}>{d.name}</option>
                ))}
              </select>
            </label>

            <label>
              Doctor
              <select
                value={form.doctorId}
                disabled={mode === "edit"}
                onChange={(e) => handleDoctorChange(e.target.value)}
                required
              >
                <option value="">Select doctor</option>
                {filteredDoctors.map((doc) => (
                  <option key={doc._id} value={doc._id}>{doc.name} ({doc.speciality})</option>
                ))}
              </select>
            </label>

            <label>
              Schedule Type
              <select
                value={form.scheduleType}
                onChange={(e) => setForm({ ...form, scheduleType: e.target.value })}
              >
                {SCHEDULE_TYPES.map((type) => (
                  <option key={type.value} value={type.value}>{type.label}</option>
                ))}
              </select>
            </label>
          </div>

          <div className="sched-field-block">
            <span className="sched-field-label">Working Days (Monday–Sunday)</span>
            <div className="sched-days-row" role="group" aria-label="Working days">
              {WORKING_DAYS.map((day) => {
                const active = form.workingDays.includes(day.value);
                return (
                  <button
                    key={day.value}
                    type="button"
                    aria-pressed={active}
                    className={`sched-day-btn${active ? " active" : ""}`}
                    onClick={() => toggleDay(day.value)}
                  >
                    {day.short}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="sched-form-grid sched-form-grid-4">
            <label>
              Start Time
              <input
                type="time"
                value={form.startTime}
                onChange={(e) => setForm({ ...form, startTime: e.target.value })}
                required
              />
            </label>
            <label>
              End Time
              <input
                type="time"
                value={form.endTime}
                onChange={(e) => setForm({ ...form, endTime: e.target.value })}
                required
              />
            </label>
            <label>
              Break Start Time
              <input
                type="time"
                value={form.breakStartTime}
                onChange={(e) => setForm({ ...form, breakStartTime: e.target.value })}
              />
            </label>
            <label>
              Break End Time
              <input
                type="time"
                value={form.breakEndTime}
                onChange={(e) => setForm({ ...form, breakEndTime: e.target.value })}
              />
            </label>
          </div>

          <div className="sched-form-grid sched-form-grid-4">
            <label>
              Slot Duration
              <select
                value={form.slotDuration}
                onChange={(e) => setForm({ ...form, slotDuration: Number(e.target.value) })}
              >
                {SLOT_DURATIONS.map((mins) => (
                  <option key={mins} value={mins}>{mins} minutes</option>
                ))}
              </select>
            </label>
            <label>
              Consultation Fee (₹)
              <input
                type="number"
                min="0"
                max="100000"
                value={form.consultationFee}
                onChange={(e) => setForm({ ...form, consultationFee: e.target.value })}
                required
              />
            </label>
            <label>
              Effective Start Date
              <input
                type="date"
                value={form.effectiveStartDate}
                onChange={(e) => setForm({ ...form, effectiveStartDate: e.target.value })}
                required
              />
            </label>
            <label>
              Effective End Date
              <input
                type="date"
                value={form.effectiveEndDate}
                min={form.effectiveStartDate}
                onChange={(e) => setForm({ ...form, effectiveEndDate: e.target.value })}
              />
            </label>
          </div>

          <div className="sched-form-grid">
            <label>
              Schedule Status
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
              >
                {SCHEDULE_STATUSES.map((st) => (
                  <option key={st.value} value={st.value}>{st.label}</option>
                ))}
              </select>
            </label>
            <label>
              Operational Notes (optional)
              <input
                type="text"
                maxLength="500"
                value={form.notes}
                placeholder="OPD room, clinic instructions, or roster note"
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
              />
            </label>
          </div>

          <div className="sched-preview-strip">
            <span>Generated slots per working day</span>
            <strong className="tabular-nums">{slotEstimate} slots</strong>
          </div>

          {error && <p className="inline-error" role="alert">{error}</p>}
          {conflicts.length > 0 && (
            <div className="sched-conflict-list" role="alert">
              <strong>Overlapping active schedules detected:</strong>
              <ul>
                {conflicts.map((c) => (
                  <li key={c.scheduleId}>
                    {c.scheduleType} ({c.startTime}–{c.endTime}) on {c.sharedDays?.join(", ")}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="sched-modal-actions">
            <button type="button" className="button button-outline" onClick={onClose}>Cancel</button>
            <button type="submit" className="button button-primary" disabled={saving}>
              {saving ? "Saving…" : mode === "edit" ? "Save Schedule Changes" : "Create Schedule"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

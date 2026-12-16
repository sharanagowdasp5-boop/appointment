import { useCallback, useEffect, useState } from "react";
import { api } from "../api/client";

const REQUEST_TYPES = [
  "General Assistance",
  "Check Patient Vitals",
  "Injection Assistance",
  "Dressing Assistance",
  "Emergency Assistance",
];

const PRIORITIES = [
  { value: "normal", label: "Normal" },
  { value: "urgent", label: "Urgent" },
  { value: "emergency", label: "Emergency" },
];

export default function CallNursePanel({
  assignedPatients = [],
  prefillPatient = null,
  nurseRequests = [],
  onRequestsChanged,
}) {
  const [selectedPatientId, setSelectedPatientId] = useState("");
  const [customPatientCode, setCustomPatientCode] = useState("");
  const [roomNumber, setRoomNumber] = useState("OPD-101");
  const [requestType, setRequestType] = useState("General Assistance");
  const [priority, setPriority] = useState("normal");
  const [notes, setNotes] = useState("");
  const [nurses, setNurses] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (prefillPatient) {
      if (prefillPatient.patientId) setSelectedPatientId(prefillPatient.patientId);
      if (prefillPatient.patientCode) setCustomPatientCode(prefillPatient.patientCode);
    } else if (assignedPatients.length && !selectedPatientId && !customPatientCode) {
      setSelectedPatientId(assignedPatients[0].id);
    }
  }, [assignedPatients, customPatientCode, prefillPatient, selectedPatientId]);

  const loadNurses = useCallback(async () => {
    try {
      const data = await api("/coordination/nurses");
      setNurses(data.nurses || []);
    } catch {
      // Optional overview list
    }
  }, []);

  useEffect(() => {
    void loadNurses();
  }, [loadNurses]);

  const handleRequestTypeChange = (value) => {
    setRequestType(value);
    if (value === "Emergency Assistance") setPriority("emergency");
  };

  const submitNurseCall = async (event) => {
    event.preventDefault();
    setError("");
    setNotice("");
    const chosenPatient = assignedPatients.find((p) => p.id === selectedPatientId);
    const patientCode = (chosenPatient?.patientCode || customPatientCode).trim().toUpperCase();
    if (!patientCode) {
      setError("Select an assigned patient or enter a Patient ID / Code.");
      return;
    }
    if (!roomNumber.trim()) {
      setError("Enter the room or bed number.");
      return;
    }

    setSubmitting(true);
    try {
      const result = await api("/coordination/nurse-requests", {
        method: "POST",
        body: JSON.stringify({
          ...(chosenPatient ? { patientId: chosenPatient.id, patientName: chosenPatient.name } : {}),
          patientCode,
          ...(prefillPatient?.appointmentId ? { appointmentId: prefillPatient.appointmentId } : {}),
          roomNumber: roomNumber.trim(),
          requestType,
          priority,
          notes: notes.trim(),
        }),
      });
      setNotes("");
      setNotice(`Dispatched "${result.request.requestType}" to nurses for ${result.request.patientCode} in Room ${result.request.roomNumber}.`);
      await onRequestsChanged?.();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSubmitting(false);
    }
  };

  const availableNursesCount = nurses.filter((n) => n.availabilityStatus === "available").length;

  return (
    <section className="doctor-card rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900" id="doctor-call-nurse">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div>
          <span className="doctor-kicker">DOCTOR–NURSE COORDINATION</span>
          <h2 className="mt-1 text-lg font-semibold text-slate-900 dark:text-slate-100">Call Nurse</h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Send real-time bedside assistance requests to on-duty nurses. Unacknowledged emergency calls escalate automatically.
          </p>
        </div>
        <div className="text-right text-xs tabular-nums text-slate-600 dark:text-slate-400">
          <strong className="text-slate-900 dark:text-slate-100">{availableNursesCount}</strong> available / {nurses.length} nurses
        </div>
      </div>

      {error && (
        <p className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300" role="status">
          {notice}
        </p>
      )}

      <div className="mt-4 grid gap-5 lg:grid-cols-2">
        <form onSubmit={submitNurseCall} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Assigned patient
              <select
                value={selectedPatientId}
                onChange={(e) => {
                  setSelectedPatientId(e.target.value);
                  const found = assignedPatients.find((p) => p.id === e.target.value);
                  if (found) setCustomPatientCode(found.patientCode);
                }}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value="">Enter patient code manually…</option>
                {assignedPatients.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.patientCode} · {p.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Patient ID / Code
              <input
                value={customPatientCode}
                onChange={(e) => setCustomPatientCode(e.target.value)}
                placeholder="e.g. MB-P-1042"
                required={!selectedPatientId}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 uppercase dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Assistance type
              <select
                value={requestType}
                onChange={(e) => handleRequestTypeChange(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                {REQUEST_TYPES.map((type) => (
                  <option key={type} value={type}>{type}</option>
                ))}
              </select>
            </label>
            <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Room / Bed number
              <input
                value={roomNumber}
                onChange={(e) => setRoomNumber(e.target.value)}
                placeholder="ICU-101 or Room 204"
                required
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </label>
            <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Priority
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                {PRIORITIES.map((p) => (
                  <option key={p.value} value={p.value}>{p.label}</option>
                ))}
              </select>
            </label>
          </div>

          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
            Clinical instructions (optional)
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              maxLength={500}
              placeholder="e.g. Check BP and SpO2 before IV infusion"
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </label>

          <button
            type="submit"
            disabled={submitting}
            className="button button-primary w-full sm:w-auto"
          >
            {submitting ? "Dispatching request…" : "Send Call Nurse Request"}
          </button>
        </form>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
              Live Request Status &amp; History
            </h3>
            <span className="text-xs text-slate-500 tabular-nums dark:text-slate-400">{nurseRequests.length} total</span>
          </div>
          <div className="max-h-64 divide-y divide-slate-200 overflow-y-auto rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
            {nurseRequests.length ? nurseRequests.slice(0, 12).map((req) => (
              <div key={req.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-xs">
                <div>
                  <div className="font-semibold text-slate-900 dark:text-slate-100">
                    {req.requestType} · <span className="font-mono">{req.patientCode}</span> · Room {req.roomNumber}
                  </div>
                  <div className="mt-0.5 text-slate-500 tabular-nums dark:text-slate-400">
                    {new Date(req.createdAt).toLocaleTimeString()}
                    {req.acceptedByName ? ` · Accepted by ${req.acceptedByName}` : ""}
                    {req.escalated ? " · ESCALATED" : ""}
                  </div>
                </div>
                <span className={`font-semibold uppercase tabular-nums ${
                  req.status === "completed"
                    ? "text-emerald-700 dark:text-emerald-400"
                    : req.status === "accepted"
                      ? "text-blue-700 dark:text-blue-400"
                      : req.priority === "emergency" || req.escalated
                        ? "text-red-600 dark:text-red-400"
                        : "text-amber-700 dark:text-amber-400"
                }`}>
                  {req.status}
                </span>
              </div>
            )) : (
              <p className="p-4 text-center text-xs text-slate-500 dark:text-slate-400">
                No nurse assistance requests dispatched yet.
              </p>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

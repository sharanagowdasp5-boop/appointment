import { useCallback, useEffect, useState } from "react";
import { api, hospitalDate } from "../api/client";

const PRIORITIES = [
  { value: "normal", label: "Normal" },
  { value: "urgent", label: "Urgent" },
  { value: "emergency", label: "Emergency" },
];

export default function SmartAssignmentPanel({ onAssigned }) {
  const [meta, setMeta] = useState({ departments: [], doctors: [], patients: [] });
  const [loadingMeta, setLoadingMeta] = useState(true);
  const [patientMode, setPatientMode] = useState("existing");
  const [patientId, setPatientId] = useState("");
  const [walkIn, setWalkIn] = useState({ fullName: "", phone: "", age: "" });
  const [symptoms, setSymptoms] = useState("");
  const [date, setDate] = useState(() => hospitalDate());
  const [priority, setPriority] = useState("normal");
  const [preferredDepartmentId, setPreferredDepartmentId] = useState("");
  const [recommendation, setRecommendation] = useState(null);
  const [selectedDoctorSlots, setSelectedDoctorSlots] = useState({});
  const [manualDoctorId, setManualDoctorId] = useState("");
  const [manualSlot, setManualSlot] = useState("10:00");
  const [assignmentMode, setAssignmentMode] = useState("smart");
  const [recommending, setRecommending] = useState(false);
  const [assigningId, setAssigningId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadMeta = useCallback(async () => {
    setLoadingMeta(true);
    try {
      const result = await api("/coordination/meta");
      setMeta({
        departments: result.departments || [],
        doctors: result.doctors || [],
        patients: result.patients || [],
      });
      if (result.patients?.length && !patientId) {
        setPatientId(result.patients[0].id);
      }
      if (result.doctors?.length && !manualDoctorId) {
        setManualDoctorId(result.doctors[0].id);
      }
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoadingMeta(false);
    }
  }, [manualDoctorId, patientId]);

  useEffect(() => {
    void loadMeta();
  }, [loadMeta]);

  const requestRecommendation = async (event) => {
    if (event) event.preventDefault();
    setError("");
    setNotice("");
    setRecommending(true);
    try {
      const result = await api("/coordination/recommend", {
        method: "POST",
        body: JSON.stringify({
          symptoms,
          date,
          priority,
          preferredDepartmentId: preferredDepartmentId || "",
        }),
      });
      setRecommendation(result);
      const defaults = {};
      for (const doc of result.recommendedDoctors || []) {
        if (doc.nextAvailableSlot) defaults[doc.doctorId] = doc.nextAvailableSlot;
      }
      setSelectedDoctorSlots(defaults);
      if (result.effectivePriority && result.effectivePriority !== priority && priority === "normal") {
        setPriority(result.effectivePriority);
      }
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setRecommending(false);
    }
  };

  const handleAssign = async (doctorId, slot, modeLabel) => {
    setError("");
    setNotice("");
    if (patientMode === "existing" && !patientId) {
      setError("Select a patient or switch to walk-in registration.");
      return;
    }
    if (patientMode === "walkin" && (!walkIn.fullName.trim() || !walkIn.phone.trim())) {
      setError("Enter walk-in patient name and phone number.");
      return;
    }
    if (!slot) {
      setError("Select an available time slot to prevent double booking.");
      return;
    }

    setAssigningId(doctorId);
    try {
      const payload = {
        ...(patientMode === "existing"
          ? { patientId }
          : {
            walkInPatient: {
              fullName: walkIn.fullName.trim(),
              phone: walkIn.phone.trim(),
              ...(walkIn.age ? { age: Number(walkIn.age) } : {}),
            },
          }),
        doctorId,
        date,
        slot,
        priority,
        symptoms: symptoms.trim(),
        assignmentMode: priority === "emergency" ? "emergency" : modeLabel,
      };
      const result = await api("/coordination/assign", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      const assigned = result.appointment;
      setNotice(
        `Assigned ${assigned.patient.name} (${assigned.patient.patientCode}) to ${assigned.doctor.name} at ${assigned.slot} · Token #${assigned.queueToken} (${assigned.priority} priority).`,
      );
      if (patientMode === "walkin") {
        setWalkIn({ fullName: "", phone: "", age: "" });
      }
      await loadMeta();
      if (recommendation) {
        await requestRecommendation();
      }
      await onAssigned?.(assigned);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setAssigningId("");
    }
  };

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900" id="smart-patient-assignment">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div>
          <span className="text-xs font-semibold tracking-[0.14em] text-teal-700 uppercase dark:text-teal-400">
            SMART TRIAGE &amp; WORKLOAD ROUTING
          </span>
          <h2 className="mt-1 text-lg font-semibold text-slate-900 dark:text-slate-100">
            Smart Patient Assignment
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Match symptoms to departments, balance doctor workload, enforce slot locking, or manually assign urgent cases.
          </p>
        </div>
        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs font-medium dark:border-slate-700 dark:bg-slate-800" role="group" aria-label="Assignment mode">
          <button
            type="button"
            onClick={() => setAssignmentMode("smart")}
            className={`rounded-md px-3 py-1.5 transition ${assignmentMode === "smart" ? "bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white" : "text-slate-600 dark:text-slate-400"}`}
          >
            Smart Recommendation
          </button>
          <button
            type="button"
            onClick={() => setAssignmentMode("manual")}
            className={`rounded-md px-3 py-1.5 transition ${assignmentMode === "manual" ? "bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white" : "text-slate-600 dark:text-slate-400"}`}
          >
            Manual Assignment
          </button>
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

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold tracking-wide text-slate-600 uppercase dark:text-slate-400">
              1. Patient Intake
            </span>
            <div className="inline-flex gap-2 text-xs">
              <button
                type="button"
                onClick={() => setPatientMode("existing")}
                className={`underline-offset-4 ${patientMode === "existing" ? "font-semibold text-teal-700 underline dark:text-teal-400" : "text-slate-500 dark:text-slate-400"}`}
              >
                Registered Patient
              </button>
              <span className="text-slate-300 dark:text-slate-700">·</span>
              <button
                type="button"
                onClick={() => setPatientMode("walkin")}
                className={`underline-offset-4 ${patientMode === "walkin" ? "font-semibold text-teal-700 underline dark:text-teal-400" : "text-slate-500 dark:text-slate-400"}`}
              >
                Walk-in Patient
              </button>
            </div>
          </div>

          {patientMode === "existing" ? (
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
              Select patient
              <select
                value={patientId}
                onChange={(e) => setPatientId(e.target.value)}
                disabled={loadingMeta}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value="">Choose a patient…</option>
                {meta.patients.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.patientCode} · {p.name} ({p.phone || "No phone"})
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <div className="grid gap-2 sm:grid-cols-3">
              <label className="text-xs font-medium text-slate-700 sm:col-span-2 dark:text-slate-300">
                Full name
                <input
                  value={walkIn.fullName}
                  onChange={(e) => setWalkIn((c) => ({ ...c, fullName: e.target.value }))}
                  placeholder="Patient full name"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </label>
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Age
                <input
                  type="number"
                  min="1"
                  max="120"
                  value={walkIn.age}
                  onChange={(e) => setWalkIn((c) => ({ ...c, age: e.target.value }))}
                  placeholder="32"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </label>
              <label className="text-xs font-medium text-slate-700 sm:col-span-3 dark:text-slate-300">
                Phone number
                <input
                  value={walkIn.phone}
                  onChange={(e) => setWalkIn((c) => ({ ...c, phone: e.target.value }))}
                  placeholder="+91 98765 43210"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </label>
            </div>
          )}

          <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
            Presenting symptoms / chief complaint
            <textarea
              rows={2}
              value={symptoms}
              onChange={(e) => setSymptoms(e.target.value)}
              placeholder="e.g. Chest pain and shortness of breath since morning"
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </label>
        </div>

        <div className="space-y-3">
          <span className="block text-xs font-semibold tracking-wide text-slate-600 uppercase dark:text-slate-400">
            2. Triage Priority &amp; Scheduling
          </span>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm font-medium text-slate-700 dark:text-slate-300">
              Appointment date
              <input
                type="date"
                value={date}
                min={hospitalDate()}
                onChange={(e) => setDate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </label>
            <label className="text-sm font-medium text-slate-700 dark:text-slate-300">
              Priority level
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                {PRIORITIES.map((item) => (
                  <option key={item.value} value={item.value}>{item.label}</option>
                ))}
              </select>
            </label>
          </div>

          <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
            Department filter (optional)
            <select
              value={preferredDepartmentId}
              onChange={(e) => setPreferredDepartmentId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="">Auto-detect from symptoms</option>
              {meta.departments.map((dept) => (
                <option key={dept.id} value={dept.id}>{dept.name}</option>
              ))}
            </select>
          </label>

          {assignmentMode === "smart" ? (
            <button
              type="button"
              onClick={requestRecommendation}
              disabled={recommending}
              className="button button-primary w-full"
            >
              {recommending ? "Analyzing symptoms & workload…" : "Recommend Department & Doctors"}
            </button>
          ) : (
            <div className="grid gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:grid-cols-3 dark:border-slate-800 dark:bg-slate-800/50">
              <label className="text-xs font-medium text-slate-700 sm:col-span-2 dark:text-slate-300">
                Doctor
                <select
                  value={manualDoctorId}
                  onChange={(e) => setManualDoctorId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                >
                  {meta.doctors.map((doc) => (
                    <option key={doc.id} value={doc.id}>
                      {doc.name} · {doc.speciality}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Slot (HH:mm)
                <input
                  type="time"
                  value={manualSlot}
                  onChange={(e) => setManualSlot(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </label>
              <button
                type="button"
                onClick={() => void handleAssign(manualDoctorId, manualSlot, "manual-staff")}
                disabled={!manualDoctorId || assigningId === manualDoctorId}
                className="button button-primary sm:col-span-3"
              >
                {assigningId === manualDoctorId ? "Assigning…" : "Assign Manually"}
              </button>
            </div>
          )}
        </div>
      </div>

      {assignmentMode === "smart" && recommendation && (
        <div className="mt-5 border-t border-slate-200 pt-4 dark:border-slate-800">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-800 dark:bg-slate-800/60">
            <div>
              <span className="text-xs font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
                Recommended Department
              </span>
              <div className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {recommendation.recommendedDepartment?.name || "General Medicine"}
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400">{recommendation.rationale}</p>
            </div>
            <div className="text-right text-xs tabular-nums">
              <span className={`font-semibold uppercase ${recommendation.effectivePriority === "emergency" ? "text-red-600 dark:text-red-400" : recommendation.effectivePriority === "urgent" ? "text-amber-600 dark:text-amber-400" : "text-emerald-700 dark:text-emerald-400"}`}>
                {recommendation.effectivePriority} priority
              </span>
              <div className="text-slate-500 dark:text-slate-400">{recommendation.date}</div>
            </div>
          </div>

          <div className="mt-3 overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500 uppercase dark:border-slate-800 dark:text-slate-400">
                  <th className="py-2 pr-3">Clinician</th>
                  <th className="py-2 pr-3">Match &amp; Workload</th>
                  <th className="py-2 pr-3">Open Slot</th>
                  <th className="py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {(recommendation.recommendedDoctors || []).map((doc) => {
                  const chosenSlot = selectedDoctorSlots[doc.doctorId] || doc.nextAvailableSlot || "";
                  return (
                    <tr key={doc.doctorId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 pr-3">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">{doc.name}</div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {doc.department?.name || doc.speciality} · Score {doc.score}
                        </div>
                      </td>
                      <td className="py-2.5 pr-3">
                        <div className="text-xs text-slate-700 dark:text-slate-300">{doc.matchReason}</div>
                        <div className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
                          Workload today: {doc.workloadCount} visits
                        </div>
                      </td>
                      <td className="py-2.5 pr-3">
                        {doc.openSlots?.length ? (
                          <select
                            aria-label={`Select slot for ${doc.name}`}
                            value={chosenSlot}
                            onChange={(e) => setSelectedDoctorSlots((c) => ({ ...c, [doc.doctorId]: e.target.value }))}
                            className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                          >
                            {doc.openSlots.map((slot) => (
                              <option key={slot} value={slot}>{slot}</option>
                            ))}
                          </select>
                        ) : (
                          <span className="text-xs text-red-600 dark:text-red-400">
                            {doc.isBlocked ? "Blocked" : "No slots"}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 text-right">
                        <button
                          type="button"
                          disabled={!chosenSlot || assigningId === doc.doctorId}
                          onClick={() => void handleAssign(doc.doctorId, chosenSlot, "smart-recommended")}
                          className="button button-primary button-small whitespace-nowrap"
                        >
                          {assigningId === doc.doctorId ? "Assigning…" : "Assign Doctor"}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!recommendation.recommendedDoctors?.length && (
              <p className="py-4 text-center text-sm text-slate-500 dark:text-slate-400">
                No active doctors match this hospital filter.
              </p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

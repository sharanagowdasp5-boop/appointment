import { useCallback, useEffect, useState } from "react";
import { api, formatDate } from "../api/client";

export default function DoctorPatientChartModal({ patientId, appointmentId = null, onClose, onCallNurse }) {
  const [chart, setChart] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);

  const [chiefComplaint, setChiefComplaint] = useState("");
  const [symptomsInput, setSymptomsInput] = useState("");
  const [allergiesInput, setAllergiesInput] = useState("");
  const [bloodGroup, setBloodGroup] = useState("");
  const [diagnosis, setDiagnosis] = useState("");
  const [medicalHistory, setMedicalHistory] = useState("");
  const [consultationNotes, setConsultationNotes] = useState("");
  const [medicine, setMedicine] = useState("");
  const [dosage, setDosage] = useState("");
  const [frequency, setFrequency] = useState("");
  const [duration, setDuration] = useState("");

  const loadChart = useCallback(async () => {
    if (!patientId) return;
    setLoading(true);
    setError("");
    try {
      const data = await api(`/coordination/doctor/patients/${encodeURIComponent(patientId)}/records`);
      setChart(data);
      setBloodGroup(data.patient?.bloodGroup && data.patient.bloodGroup !== "Not recorded" ? data.patient.bloodGroup : "");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, [patientId]);

  useEffect(() => {
    void loadChart();
  }, [loadChart]);

  const handleSaveRecord = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const symptoms = symptomsInput.split(",").map((s) => s.trim()).filter(Boolean);
      const allergies = allergiesInput.split(",").map((s) => s.trim()).filter(Boolean);
      const prescriptions = medicine.trim()
        ? [{ medicine: medicine.trim(), dosage: dosage.trim(), frequency: frequency.trim(), duration: duration.trim(), instructions: consultationNotes.trim().slice(0, 250) }]
        : [];

      await api(`/coordination/doctor/patients/${encodeURIComponent(patientId)}/records`, {
        method: "POST",
        body: JSON.stringify({
          ...(appointmentId ? { appointmentId } : {}),
          chiefComplaint: chiefComplaint.trim(),
          symptoms,
          allergies,
          bloodGroup: bloodGroup.trim() || undefined,
          medicalHistory: medicalHistory.trim() || undefined,
          diagnosis: diagnosis.trim(),
          consultationNotes: consultationNotes.trim() || undefined,
          prescriptions,
        }),
      });
      setChiefComplaint("");
      setSymptomsInput("");
      setAllergiesInput("");
      setDiagnosis("");
      setMedicalHistory("");
      setConsultationNotes("");
      setMedicine("");
      setDosage("");
      setFrequency("");
      setDuration("");
      setNotice("Clinical chart updated and access audited.");
      await loadChart();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  };

  if (!patientId) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-950/60 p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Authorized Patient Medical Record"
    >
      <div className="my-4 w-full max-w-5xl rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div>
            <span className="text-xs font-semibold tracking-[0.14em] text-teal-700 uppercase dark:text-teal-400">
              AUTHORIZED CLINICAL CHART · AUDIT LOGGED
            </span>
            <h2 className="mt-0.5 text-xl font-bold text-slate-900 dark:text-slate-100">
              {chart?.patient?.name || "Patient Medical Record"}
            </h2>
            {chart?.patient && (
              <p className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
                Patient ID: <strong className="text-slate-800 dark:text-slate-200">{chart.patient.patientCode}</strong>
                {chart.patient.age ? ` · ${chart.patient.age} yrs` : ""}
                {chart.patient.gender ? ` · ${chart.patient.gender}` : ""}
                {chart.patient.bloodGroup ? ` · Blood: ${chart.patient.bloodGroup}` : ""}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2">
            {chart?.patient && onCallNurse && (
              <button
                type="button"
                className="button button-primary button-small"
                onClick={() => onCallNurse({
                  patientId: chart.patient.id,
                  patientCode: chart.patient.patientCode,
                  patientName: chart.patient.name,
                  appointmentId,
                })}
              >
                Call Nurse for Patient
              </button>
            )}
            <button type="button" className="button button-outline button-small" onClick={onClose}>
              Close chart
            </button>
          </div>
        </header>

        <div className="p-6">
          {error && (
            <p className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300" role="alert">
              {error}
            </p>
          )}
          {notice && (
            <p className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300" role="status">
              {notice}
            </p>
          )}

          {loading && !chart ? (
            <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
              Verifying doctor authorization &amp; decrypting patient records…
            </div>
          ) : chart ? (
            <div className="space-y-6">
              <div className="grid gap-4 md:grid-cols-3">
                <section className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/40">
                  <h3 className="text-xs font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
                    Patient Details
                  </h3>
                  <dl className="mt-2 space-y-1.5 text-sm">
                    <div className="flex justify-between gap-2"><dt className="text-slate-500 dark:text-slate-400">Patient ID</dt><dd className="font-mono font-semibold text-slate-900 dark:text-slate-100">{chart.patient.patientCode}</dd></div>
                    <div className="flex justify-between gap-2"><dt className="text-slate-500 dark:text-slate-400">Phone</dt><dd className="tabular-nums text-slate-900 dark:text-slate-100">{chart.patient.phone || "Not shared"}</dd></div>
                    <div className="flex justify-between gap-2"><dt className="text-slate-500 dark:text-slate-400">Email</dt><dd className="truncate text-slate-900 dark:text-slate-100">{chart.patient.email || "—"}</dd></div>
                    <div className="flex justify-between gap-2"><dt className="text-slate-500 dark:text-slate-400">Blood Group</dt><dd className="font-semibold text-slate-900 dark:text-slate-100">{chart.patient.bloodGroup}</dd></div>
                    <div className="flex justify-between gap-2"><dt className="text-slate-500 dark:text-slate-400">Emergency Contact</dt><dd className="text-slate-900 dark:text-slate-100">{chart.patient.emergencyContact?.phone || chart.patient.emergencyContact?.name || "—"}</dd></div>
                  </dl>
                </section>

                <section className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/40">
                  <h3 className="text-xs font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
                    Allergies &amp; Symptoms
                  </h3>
                  <div className="mt-2 space-y-2 text-sm">
                    <div>
                      <span className="text-xs font-medium text-red-700 dark:text-red-400">Allergies:</span>
                      <p className="mt-0.5 text-slate-800 dark:text-slate-200">
                        {chart.allergies?.length ? chart.allergies.join(", ") : "No known allergies recorded"}
                      </p>
                    </div>
                    <div>
                      <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Symptoms &amp; Chief Complaints:</span>
                      <p className="mt-0.5 text-slate-800 dark:text-slate-200">
                        {chart.symptomsAndComplaints?.length ? chart.symptomsAndComplaints.join(" · ") : "None recorded"}
                      </p>
                    </div>
                  </div>
                </section>

                <section className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/40">
                  <h3 className="text-xs font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
                    IoT Sensor Readings
                  </h3>
                  {chart.iotSensorReadings?.latest ? (
                    <div className="mt-2 space-y-2">
                      <div className="grid grid-cols-3 gap-2 text-center">
                        <div className="rounded-lg border border-slate-200 bg-white p-2 dark:border-slate-700 dark:bg-slate-900">
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">HR</div>
                          <div className="text-base font-bold text-slate-900 tabular-nums dark:text-white">{chart.iotSensorReadings.latest.heartRate}</div>
                          <div className="text-[10px] text-slate-400">bpm</div>
                        </div>
                        <div className="rounded-lg border border-slate-200 bg-white p-2 dark:border-slate-700 dark:bg-slate-900">
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">SpO2</div>
                          <div className="text-base font-bold text-slate-900 tabular-nums dark:text-white">{chart.iotSensorReadings.latest.spo2}%</div>
                          <div className="text-[10px] text-slate-400">O2 sat</div>
                        </div>
                        <div className="rounded-lg border border-slate-200 bg-white p-2 dark:border-slate-700 dark:bg-slate-900">
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">Temp</div>
                          <div className="text-base font-bold text-slate-900 tabular-nums dark:text-white">{chart.iotSensorReadings.latest.temperature}°</div>
                          <div className="text-[10px] text-slate-400">Celsius</div>
                        </div>
                      </div>
                      <p className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
                        Device {chart.iotSensorReadings.device?.deviceId} · Bed {chart.iotSensorReadings.device?.bedNumber || "—"} · {new Date(chart.iotSensorReadings.latest.recordedAt).toLocaleTimeString()}
                      </p>
                    </div>
                  ) : (
                    <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">No active IoT sensor telemetry linked.</p>
                  )}
                </section>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <section className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Medical History</h3>
                  <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700 dark:text-slate-300">
                    {chart.medicalHistory}
                  </p>
                  <h4 className="mt-4 text-xs font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
                    Previous Consultation Records
                  </h4>
                  <div className="mt-2 max-h-48 space-y-2 overflow-y-auto pr-1">
                    {(chart.previousConsultations || []).map((c) => (
                      <div key={c.id} className="rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-800">
                        <div className="flex justify-between font-semibold text-slate-900 dark:text-slate-100">
                          <span>{formatDate(c.date)} · {c.slot}</span>
                          <span className="uppercase">{c.status}</span>
                        </div>
                        <div className="mt-0.5 text-slate-600 dark:text-slate-400">
                          {c.department} {c.reasonForVisit ? `· ${c.reasonForVisit}` : ""}
                        </div>
                      </div>
                    ))}
                    {!chart.previousConsultations?.length && (
                      <p className="text-xs text-slate-500 dark:text-slate-400">No previous consultations found.</p>
                    )}
                  </div>
                </section>

                <section className="space-y-4 rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Previous Prescriptions</h3>
                    <div className="mt-2 max-h-36 space-y-2 overflow-y-auto pr-1">
                      {(chart.previousPrescriptions || []).map((rx, idx) => (
                        <div key={`${rx.medicine}-${idx}`} className="rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-800">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            {rx.medicine} {rx.dosage ? `· ${rx.dosage}` : ""} {rx.frequency ? `· ${rx.frequency}` : ""} {rx.duration ? `(${rx.duration})` : ""}
                          </div>
                          {rx.instructions && <p className="mt-0.5 text-slate-600 dark:text-slate-400">{rx.instructions}</p>}
                          <div className="mt-0.5 text-[11px] text-slate-400">{rx.prescribedBy} {rx.date ? `· ${formatDate(rx.date)}` : ""}</div>
                        </div>
                      ))}
                      {!chart.previousPrescriptions?.length && (
                        <p className="text-xs text-slate-500 dark:text-slate-400">No prior prescriptions recorded.</p>
                      )}
                    </div>
                  </div>

                  <div className="border-t border-slate-200 pt-3 dark:border-slate-800">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Lab Reports</h3>
                    <div className="mt-2 max-h-36 space-y-2 overflow-y-auto pr-1">
                      {(chart.labReports || []).map((lab, idx) => (
                        <div key={`${lab.title}-${idx}`} className="rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-800">
                          <div className="flex justify-between font-semibold text-slate-900 dark:text-slate-100">
                            <span>{lab.title}</span>
                            <span className="text-teal-700 dark:text-teal-400">{lab.status}</span>
                          </div>
                          {lab.summary && <p className="mt-0.5 text-slate-600 dark:text-slate-400">{lab.summary}</p>}
                        </div>
                      ))}
                      {!chart.labReports?.length && (
                        <p className="text-xs text-slate-500 dark:text-slate-400">No lab reports uploaded or analyzed yet.</p>
                      )}
                    </div>
                  </div>
                </section>
              </div>

              <form onSubmit={handleSaveRecord} className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/30">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Update Clinical Record (Clinician Only · Encrypted)
                  </h3>
                  <span className="text-xs text-slate-500 dark:text-slate-400">Stored in PatientMedicalRecord + AuditLog</span>
                </div>
                <div className="mt-3 grid gap-3 sm:grid-cols-3">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Chief complaint
                    <input value={chiefComplaint} onChange={(e) => setChiefComplaint(e.target.value)} placeholder="e.g. Persistent chest tightness" className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100" />
                  </label>
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Symptoms (comma separated)
                    <input value={symptomsInput} onChange={(e) => setSymptomsInput(e.target.value)} placeholder="Fever, Fatigue" className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100" />
                  </label>
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Allergies (comma separated)
                    <input value={allergiesInput} onChange={(e) => setAllergiesInput(e.target.value)} placeholder="Penicillin, Peanuts" className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100" />
                  </label>
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Diagnosis
                    <input value={diagnosis} onChange={(e) => setDiagnosis(e.target.value)} placeholder="Clinical diagnosis" className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100" />
                  </label>
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Blood Group
                    <input value={bloodGroup} onChange={(e) => setBloodGroup(e.target.value)} placeholder="O+" className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100" />
                  </label>
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Medical History Update
                    <input value={medicalHistory} onChange={(e) => setMedicalHistory(e.target.value)} placeholder="Update chronic/surgical history" className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100" />
                  </label>
                </div>

                <div className="mt-3 grid gap-3 sm:grid-cols-4">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Prescription Medicine
                    <input value={medicine} onChange={(e) => setMedicine(e.target.value)} placeholder="Optional medicine" className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100" />
                  </label>
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Dosage
                    <input value={dosage} onChange={(e) => setDosage(e.target.value)} placeholder="500 mg" className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100" />
                  </label>
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Frequency
                    <input value={frequency} onChange={(e) => setFrequency(e.target.value)} placeholder="Twice daily" className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100" />
                  </label>
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Duration
                    <input value={duration} onChange={(e) => setDuration(e.target.value)} placeholder="5 days" className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100" />
                  </label>
                </div>

                <label className="mt-3 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Consultation notes
                  <textarea rows={2} value={consultationNotes} onChange={(e) => setConsultationNotes(e.target.value)} placeholder="Clinical observations, plan, and instructions" className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100" />
                </label>

                <div className="mt-3 flex justify-end">
                  <button type="submit" disabled={saving} className="button button-primary button-small">
                    {saving ? "Encrypting & Saving…" : "Save to Clinical Record"}
                  </button>
                </div>
              </form>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

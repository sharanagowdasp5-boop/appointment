import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  CheckCircle2,
  ClipboardCheck,
  FileText,
  FlaskConical,
  Mic,
  MicOff,
  Pause,
  Play,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Volume2,
} from "lucide-react";
import { api } from "../api/client";
import { useApp } from "../contexts/AppContext";

const SAMPLE_LAB_TEXT = `Hemoglobin: 10.9 g/dL
WBC: 12.6 10^3/uL
Platelets: 245 10^3/uL
Fasting Blood Glucose: 124 mg/dL
HbA1c: 6.4 %
Serum Creatinine: 0.9 mg/dL`;

const VOICE_PRESETS = [
  "Show next patient",
  "Open patient history",
  "Show today's appointments",
  "Display previous prescriptions",
  "Save consultation draft",
];

export default function DoctorAiWorkspace() {
  const { user } = useApp();
  const [patients, setPatients] = useState([]);
  const [selectedCode, setSelectedCode] = useState("MB-P-1042");
  const [historyData, setHistoryData] = useState(null);
  const [drafts, setDrafts] = useState([]);
  const [activeDraft, setActiveDraft] = useState(null);

  // Ambient consultation capture state
  const [consentObtained, setConsentObtained] = useState(false);
  const [retentionHours, setRetentionHours] = useState(24);
  const [recordingState, setRecordingState] = useState("idle"); // idle | recording | paused
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [transcript, setTranscript] = useState(
    "Patient reports 2 days of intermittent low-grade fever, dry cough, and mild fatigue. Denies chest pain. Advised Paracetamol 500mg SOS for fever and Complete Blood Count (CBC) screening.",
  );
  const [doctorNotes, setDoctorNotes] = useState("");
  const [generatingDraft, setGeneratingDraft] = useState(false);
  const [approvingDraft, setApprovingDraft] = useState(false);

  // Voice assistant state
  const [voiceCommandText, setVoiceCommandText] = useState("");
  const [listeningVoice, setListeningVoice] = useState(false);
  const [voiceResponse, setVoiceResponse] = useState(null);
  const recognitionRef = useRef(null);

  // Lab assistant state
  const [labTitle, setLabTitle] = useState("Complete Blood Count & Metabolic Panel");
  const [labText, setLabText] = useState(SAMPLE_LAB_TEXT);
  const [labFile, setLabFile] = useState(null);
  const [labResult, setLabResult] = useState(null);
  const [analyzingLab, setAnalyzingLab] = useState(false);

  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const loadClinicalContext = useCallback(async (patientCode) => {
    try {
      const [patientsRes, summaryRes, draftsRes] = await Promise.all([
        api("/clinical-ai/patients"),
        api(`/clinical-ai/patients/${encodeURIComponent(patientCode)}/summary`),
        api("/clinical-ai/consultations"),
      ]);
      setPatients(patientsRes.patients || []);
      setHistoryData(summaryRes);
      setDrafts(draftsRes.drafts || []);
      if (draftsRes.drafts?.[0]) {
        setActiveDraft((prev) => prev || draftsRes.drafts[0]);
      }
    } catch (err) {
      setError(err.message);
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    void loadClinicalContext(selectedCode);
  }, [loadClinicalContext, selectedCode, user]);

  useEffect(() => {
    if (recordingState !== "recording") return undefined;
    const timer = setInterval(() => setElapsedSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [recordingState]);

  const startOrResumeAmbient = () => {
    if (!consentObtained) {
      setError("Patient informed consent must be checked before starting ambient recording.");
      return;
    }
    setError("");
    setRecordingState("recording");

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SpeechRecognition) {
      try {
        const rec = new SpeechRecognition();
        rec.continuous = true;
        rec.interimResults = false;
        rec.lang = "en-US";
        rec.onresult = (event) => {
          const text = Array.from(event.results)
            .slice(event.resultIndex)
            .map((r) => r[0]?.transcript || "")
            .join(" ");
          if (text.trim()) {
            setTranscript((prev) => `${prev ? `${prev} ` : ""}${text.trim()}`);
          }
        };
        rec.start();
        recognitionRef.current = rec;
      } catch {
        // Safe fallback to manual/live text transcript box
      }
    }
  };

  const pauseAmbient = () => {
    recognitionRef.current?.stop();
    setRecordingState("paused");
  };

  const stopAmbient = () => {
    recognitionRef.current?.stop();
    setRecordingState("idle");
  };

  const generateDraft = async () => {
    if (!consentObtained) {
      setError("Informed patient consent is mandatory before generating an AI consultation note.");
      return;
    }
    try {
      setError("");
      setGeneratingDraft(true);
      const patient = patients.find((p) => p.patientCode === selectedCode);
      const res = await api("/clinical-ai/consultations/draft", {
        method: "POST",
        body: JSON.stringify({
          patientCode: selectedCode,
          patientName: patient?.name || selectedCode,
          transcript,
          doctorNotes,
          consentObtained: true,
          retentionHours: Number(retentionHours),
        }),
      });
      setActiveDraft(res.draft);
      setDrafts((prev) => [res.draft, ...prev]);
      setNotice("Structured clinical note & prescription draft ready for your review.");
    } catch (err) {
      setError(err.message);
    } finally {
      setGeneratingDraft(false);
    }
  };

  const approveActiveDraft = async () => {
    if (!activeDraft) return;
    try {
      setError("");
      setApprovingDraft(true);
      const res = await api(`/clinical-ai/consultations/${encodeURIComponent(activeDraft.draftId)}/approve`, {
        method: "POST",
        body: JSON.stringify({
          clinicalNoteDraft: activeDraft.clinicalNoteDraft,
          diagnosisDraft: activeDraft.diagnosisDraft,
          prescriptionDraft: activeDraft.prescriptionDraft || [],
          labRequests: activeDraft.labRequests || [],
          followUpRecommendation: activeDraft.followUpRecommendation || "",
        }),
      });
      setActiveDraft(res.draft);
      setDrafts((prev) => prev.map((d) => (d.draftId === res.draft.draftId ? res.draft : d)));
      setNotice(`Clinical note & prescription ${res.draft.draftId} verified and approved.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setApprovingDraft(false);
    }
  };

  const purgeRecording = async (draftId) => {
    try {
      setError("");
      const res = await api(`/clinical-ai/consultations/${encodeURIComponent(draftId)}/purge-audio`, {
        method: "POST",
        body: JSON.stringify({}),
      });
      setActiveDraft(res.draft);
      setDrafts((prev) => prev.map((d) => (d.draftId === res.draft.draftId ? res.draft : d)));
      setNotice("Consultation audio and raw transcript purged immediately per privacy retention policy.");
    } catch (err) {
      setError(err.message);
    }
  };

  const verifyHistorySummary = async () => {
    try {
      setError("");
      const res = await api(`/clinical-ai/patients/${encodeURIComponent(selectedCode)}/verify-summary`, {
        method: "POST",
        body: JSON.stringify({}),
      });
      setHistoryData((prev) => ({
        ...prev,
        profile: { ...prev?.profile, summaryVerifiedBy: res.verifiedBy, summaryVerifiedAt: res.verifiedAt },
      }));
      setNotice(`Patient history summary verified by ${res.verifiedBy}.`);
    } catch (err) {
      setError(err.message);
    }
  };

  const runVoiceCommand = async (commandInput) => {
    const cmd = (commandInput ?? voiceCommandText).trim();
    if (!cmd) return;
    try {
      setError("");
      setVoiceCommandText(cmd);
      const res = await api("/clinical-ai/voice-command", {
        method: "POST",
        body: JSON.stringify({ commandText: cmd, patientCode: selectedCode }),
      });
      setVoiceResponse(res);
      if (res.intent === "SHOW_NEXT_PATIENT" && res.payload?.nextPatient?.patientCode) {
        const nextIdx = patients.findIndex((p) => p.patientCode === selectedCode);
        const nextPatient = patients[(nextIdx + 1) % Math.max(1, patients.length)];
        if (nextPatient) setSelectedCode(nextPatient.patientCode);
      } else if (res.intent === "SAVE_CONSULTATION_DRAFT" && consentObtained) {
        await generateDraft();
      }
      if ("speechSynthesis" in window && res.spokenReply) {
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(new SpeechSynthesisUtterance(res.spokenReply));
      }
    } catch (err) {
      setError(err.message);
    }
  };

  const triggerMicVoiceCommand = () => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setError("Browser speech recognition unavailable — click a preset voice command or type above.");
      return;
    }
    try {
      const rec = new SpeechRecognition();
      rec.lang = "en-US";
      setListeningVoice(true);
      rec.onresult = (e) => {
        const spoken = e.results[0]?.[0]?.transcript || "";
        setListeningVoice(false);
        if (spoken) void runVoiceCommand(spoken);
      };
      rec.onerror = () => setListeningVoice(false);
      rec.onend = () => setListeningVoice(false);
      rec.start();
    } catch {
      setListeningVoice(false);
    }
  };

  const runLabAnalysis = async (event) => {
    event.preventDefault();
    try {
      setError("");
      setAnalyzingLab(true);
      const formData = new FormData();
      formData.append("patientCode", selectedCode);
      formData.append("reportTitle", labTitle);
      formData.append("reportText", labText);
      if (labFile) formData.append("reportFile", labFile);
      const res = await api("/clinical-ai/labs/analyze", { method: "POST", body: formData });
      setLabResult(res.analysis);
    } catch (err) {
      setError(err.message);
    } finally {
      setAnalyzingLab(false);
    }
  };

  if (!user) {
    return (
      <div className="mx-auto max-w-3xl rounded-2xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
        <Sparkles className="mx-auto h-10 w-10 text-blue-600" />
        <h1 className="mt-3 text-2xl font-bold text-slate-900 dark:text-white">MediFlow AI Clinical Copilot</h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
          Please sign in with a Doctor or Clinical Admin account to access ambient AI consultations, hands-free voice commands, patient history verification, and lab assistants.
        </p>
        <Link to="/login" className="mt-5 inline-flex rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700">
          Sign in to Clinician Portal
        </Link>
      </div>
    );
  }

  const profile = historyData?.profile;
  const summary = historyData?.summary;

  return (
    <div className="mx-auto max-w-7xl space-y-6 pb-10">
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400">
              <Sparkles className="h-4 w-4" />
              MediFlow AI Doctor Copilot
            </span>
            <h1 className="mt-1 text-2xl font-bold text-slate-900 dark:text-white sm:text-3xl">
              Ambient Consultation, Voice Assistant &amp; Clinical AI
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
              Spend less time typing: capture consented consultations, summarize longitudinal records, and interpret lab reports with mandatory physician sign-off.
            </p>
          </div>
          <Link to="/iot-monitoring" className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-semibold text-slate-700 hover:border-blue-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
            Open Live IoT Vitals →
          </Link>
        </div>

        {/* Hands-free Voice Command Assistant */}
        <div className="mt-5 rounded-xl border border-blue-100 bg-blue-50/60 p-4 dark:border-blue-900/50 dark:bg-blue-950/30">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={triggerMicVoiceCommand}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold text-white transition ${
                listeningVoice ? "bg-rose-600 animate-pulse" : "bg-blue-600 hover:bg-blue-700"
              }`}
            >
              {listeningVoice ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              {listeningVoice ? "Listening…" : "Speak Voice Command"}
            </button>
            <input
              type="text"
              value={voiceCommandText}
              onChange={(e) => setVoiceCommandText(e.target.value)}
              placeholder='Try: "Show next patient" or "Open patient history"'
              className="min-w-[220px] flex-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
            <button
              type="button"
              onClick={() => runVoiceCommand()}
              className="rounded-xl border border-blue-200 bg-white px-3.5 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-50 dark:border-blue-800 dark:bg-slate-800 dark:text-blue-300"
            >
              Run Command
            </button>
          </div>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {VOICE_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => runVoiceCommand(preset)}
                className="rounded-lg bg-white/90 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-blue-100 hover:text-blue-800 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-blue-900"
              >
                “{preset}”
              </button>
            ))}
          </div>
          {voiceResponse && (
            <div className="mt-3 flex items-center gap-2 rounded-lg bg-white/90 px-3 py-2 text-xs text-slate-800 dark:bg-slate-900 dark:text-slate-200">
              <Volume2 className="h-4 w-4 text-blue-600 shrink-0" />
              <span><strong>{voiceResponse.intent}:</strong> {voiceResponse.spokenReply}</span>
            </div>
          )}
        </div>

        {notice && <p className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-medium text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200">{notice}</p>}
        {error && <p className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-medium text-rose-800 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200">{error}</p>}
      </section>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Column 1: Patient Selector + AI History Summary */}
        <section className="space-y-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">Active Consultation Queue</h2>
            <div className="mt-3 space-y-2">
              {patients.map((p) => (
                <button
                  key={p.patientCode}
                  type="button"
                  onClick={() => setSelectedCode(p.patientCode)}
                  className={`w-full rounded-xl border p-3 text-left text-xs transition ${
                    selectedCode === p.patientCode
                      ? "border-blue-500 bg-blue-50/70 dark:border-blue-400 dark:bg-blue-950/40"
                      : "border-slate-200 bg-slate-50/50 hover:border-blue-300 dark:border-slate-800 dark:bg-slate-800/50"
                  }`}
                >
                  <div className="flex items-center justify-between font-bold text-slate-900 dark:text-white">
                    <span>{p.name}</span>
                    <span className="text-blue-600 dark:text-blue-400">{p.patientCode}</span>
                  </div>
                  <p className="mt-0.5 text-slate-500 dark:text-slate-400">{p.age}y · {p.gender} · Blood {p.bloodGroup}</p>
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">AI Patient History Summary</h2>
              {profile?.summaryVerifiedBy ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                  <ShieldCheck className="h-3 w-3" /> Verified
                </span>
              ) : (
                <button
                  type="button"
                  onClick={verifyHistorySummary}
                  className="rounded-lg bg-blue-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-blue-700"
                >
                  Verify Summary
                </button>
              )}
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
              {summary?.summaryText || "Loading longitudinal clinical summary…"}
            </p>
            {summary?.highlights?.length > 0 && (
              <ul className="mt-3 space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                {summary.highlights.map((item) => (
                  <li key={item} className="rounded-lg bg-slate-50 px-3 py-2 dark:bg-slate-800/70">• {item}</li>
                ))}
              </ul>
            )}
          </div>
        </section>

        {/* Column 2-3: Ambient Scribe + Approval + Lab Report Assistant */}
        <section className="space-y-6 lg:col-span-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900 dark:text-white">
                <FileText className="h-5 w-5 text-blue-600" />
                AI Ambient Doctor Consultation
              </h2>
              <span className="text-xs font-mono text-slate-500 tabular-nums">
                {recordingState === "recording" ? "REC ● " : recordingState === "paused" ? "PAUSED · " : ""}
                {Math.floor(elapsedSeconds / 60).toString().padStart(2, "0")}:{(elapsedSeconds % 60).toString().padStart(2, "0")}
              </span>
            </div>

            <label className="mt-3 flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs font-medium text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
              <input
                type="checkbox"
                checked={consentObtained}
                onChange={(e) => setConsentObtained(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded"
              />
              <span>
                <strong>Informed Patient Consent Verified:</strong> Patient consented to ambient clinical scribing. Audio and raw transcripts are encrypted and automatically purged after the configured retention period.
              </span>
            </label>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={!consentObtained || recordingState === "recording"}
                onClick={startOrResumeAmbient}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                <Play className="h-3.5 w-3.5" /> {recordingState === "paused" ? "Resume Recording" : "Start Ambient Capture"}
              </button>
              <button
                type="button"
                disabled={recordingState !== "recording"}
                onClick={pauseAmbient}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <Pause className="h-3.5 w-3.5" /> Pause
              </button>
              <button
                type="button"
                disabled={recordingState === "idle"}
                onClick={stopAmbient}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 disabled:opacity-40 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300"
              >
                <Square className="h-3.5 w-3.5" /> Stop
              </button>
              <select
                value={retentionHours}
                onChange={(e) => setRetentionHours(Number(e.target.value))}
                aria-label="Recording retention policy"
                className="ml-auto rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <option value={1}>Retention: Purge after 1h</option>
                <option value={24}>Retention: Purge after 24h</option>
                <option value={168}>Retention: Purge after 7 days</option>
              </select>
            </div>

            <div className="mt-3 grid gap-3">
              <textarea
                rows={3}
                value={transcript}
                onChange={(e) => setTranscript(e.target.value)}
                placeholder="Live speech-to-text transcript appears here..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={doctorNotes}
                  onChange={(e) => setDoctorNotes(e.target.value)}
                  placeholder="Optional doctor clinical cues (e.g. vitals stable, order CBC)..."
                  className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
                <button
                  type="button"
                  disabled={!consentObtained || generatingDraft}
                  onClick={generateDraft}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {generatingDraft ? "Generating Draft…" : "Generate SOAP & Rx Draft"}
                </button>
              </div>
            </div>

            {activeDraft && (
              <div className="mt-5 space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-700 dark:bg-slate-800/50">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-slate-900 dark:text-white">{activeDraft.draftId} · {activeDraft.patientName}</span>
                    <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${activeDraft.reviewStatus === "approved" ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300" : "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200"}`}>
                      {activeDraft.reviewStatus === "approved" ? `Approved by ${activeDraft.approvedBy}` : "Draft — Pending Doctor Approval"}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    {!activeDraft.audioPurgedAt && (
                      <button
                        type="button"
                        onClick={() => purgeRecording(activeDraft.draftId)}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-50 dark:border-rose-800 dark:bg-slate-900 dark:text-rose-300"
                      >
                        <Trash2 className="h-3 w-3" /> Purge Recording
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={approvingDraft}
                      onClick={approveActiveDraft}
                      className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-blue-700"
                    >
                      <ClipboardCheck className="h-3.5 w-3.5" />
                      {approvingDraft ? "Approving…" : "Approve Note & Prescription"}
                    </button>
                  </div>
                </div>

                <label className="block text-xs">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">Provisional Assessment / Diagnosis (Editable)</span>
                  <input
                    value={activeDraft.diagnosisDraft || ""}
                    onChange={(e) => setActiveDraft((prev) => ({ ...prev, diagnosisDraft: e.target.value }))}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </label>

                <label className="block text-xs">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">Structured SOAP Clinical Note Draft (Editable)</span>
                  <textarea
                    rows={5}
                    value={activeDraft.clinicalNoteDraft || ""}
                    onChange={(e) => setActiveDraft((prev) => ({ ...prev, clinicalNoteDraft: e.target.value }))}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white p-2.5 font-mono text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </label>

                <div className="grid gap-2 sm:grid-cols-2">
                  <div className="rounded-lg border border-slate-200 bg-white p-3 text-xs dark:border-slate-700 dark:bg-slate-900">
                    <strong className="text-slate-900 dark:text-white">Draft Medications</strong>
                    <ul className="mt-1.5 space-y-1 text-slate-600 dark:text-slate-300">
                      {(activeDraft.prescriptionDraft || []).map((rx, idx) => (
                        <li key={idx}>• <strong>{rx.medicine}</strong> — {rx.dosage}, {rx.frequency} ({rx.duration})</li>
                      ))}
                    </ul>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-white p-3 text-xs dark:border-slate-700 dark:bg-slate-900">
                    <strong className="text-slate-900 dark:text-white">Suggested Lab Orders &amp; Follow-up</strong>
                    <p className="mt-1 text-slate-600 dark:text-slate-300">
                      Labs: {(activeDraft.labRequests || []).join(", ") || "None"}
                    </p>
                    <p className="mt-1 text-slate-600 dark:text-slate-300">
                      Follow-up: {activeDraft.followUpRecommendation || "As advised"}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {drafts.length > 0 && (
              <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                <span className="text-slate-500 dark:text-slate-400">Saved drafts:</span>
                {drafts.slice(0, 5).map((d) => (
                  <button
                    key={d.draftId}
                    type="button"
                    onClick={() => setActiveDraft(d)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-medium text-slate-700 hover:border-blue-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    {d.reviewStatus === "approved" && <CheckCircle2 className="h-3 w-3 text-emerald-500" />}
                    {d.draftId}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* AI Lab Report Assistant */}
          <form onSubmit={runLabAnalysis} className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900 dark:text-white">
                <FlaskConical className="h-5 w-5 text-blue-600" />
                AI Lab Report Assistant (PDF / Image / Values)
              </h2>
              <button
                type="button"
                onClick={() => setLabText(SAMPLE_LAB_TEXT)}
                className="text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400"
              >
                Load Sample Panel
              </button>
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <input
                type="text"
                value={labTitle}
                onChange={(e) => setLabTitle(e.target.value)}
                placeholder="Report title"
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
              <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                <Upload className="h-4 w-4 text-blue-600" />
                <span className="truncate">{labFile ? labFile.name : "Upload PDF, PNG, or JPG report (optional)"}</span>
                <input
                  type="file"
                  accept="application/pdf,image/png,image/jpeg"
                  className="hidden"
                  onChange={(e) => setLabFile(e.target.files?.[0] || null)}
                />
              </label>
            </div>
            <textarea
              rows={3}
              value={labText}
              onChange={(e) => setLabText(e.target.value)}
              placeholder="Paste lab test lines (e.g. Hemoglobin: 10.9 g/dL, Glucose: 124 mg/dL)..."
              className="mt-3 w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
            <button
              type="submit"
              disabled={analyzingLab}
              className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              <FlaskConical className="h-3.5 w-3.5" />
              {analyzingLab ? "Analyzing Report…" : "Extract & Explain Values"}
            </button>

            {labResult && (
              <div className="mt-4 space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800/60">
                <p className="text-xs font-semibold text-slate-900 dark:text-white">{labResult.plainLanguageSummary}</p>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-700 dark:text-slate-400">
                        <th className="py-1.5 pr-3">Biomarker</th>
                        <th className="py-1.5 pr-3">Value</th>
                        <th className="py-1.5 pr-3">Reference</th>
                        <th className="py-1.5 pr-3">Flag</th>
                        <th className="py-1.5">Plain Explanation</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(labResult.extractedMetrics || []).map((m, idx) => (
                        <tr key={idx} className="border-b border-slate-100 dark:border-slate-800">
                          <td className="py-2 pr-3 font-semibold text-slate-900 dark:text-white">{m.testName}</td>
                          <td className="py-2 pr-3 tabular-nums font-bold text-slate-800 dark:text-slate-200">{m.value} {m.unit}</td>
                          <td className="py-2 pr-3 text-slate-500 dark:text-slate-400">{m.referenceRange}</td>
                          <td className="py-2 pr-3">
                            <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                              m.status === "normal"
                                ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
                                : m.status === "critical"
                                  ? "bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300"
                                  : "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200"
                            }`}>
                              {m.status}
                            </span>
                          </td>
                          <td className="py-2 text-slate-600 dark:text-slate-300">{m.explanation}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="text-[11px] font-medium text-amber-700 dark:text-amber-300">{labResult.disclaimer}</p>
              </div>
            )}
          </form>
        </section>
      </div>
    </div>
  );
}

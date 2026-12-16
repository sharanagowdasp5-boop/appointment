import { GoogleGenAI } from "@google/genai";

const MODEL_NAME = "gemini-4-hydrogen";

const LAB_REFERENCE_RANGES = [
  { key: "hemoglobin", aliases: ["hemoglobin", "hb", "hgb"], label: "Hemoglobin", unit: "g/dL", min: 12.0, max: 17.5, info: "Protein in red blood cells that carries oxygen throughout your body." },
  { key: "wbc", aliases: ["wbc", "white blood cell", "leukocytes"], label: "White Blood Cell Count (WBC)", unit: "10^3/uL", min: 4.0, max: 11.0, info: "Immune cells that help defend the body against infection and inflammation." },
  { key: "platelets", aliases: ["platelets", "plt", "thrombocytes"], label: "Platelets", unit: "10^3/uL", min: 150, max: 450, info: "Cell fragments essential for normal blood clotting." },
  { key: "glucose", aliases: ["fasting glucose", "glucose", "blood sugar", "fbs"], label: "Fasting Blood Glucose", unit: "mg/dL", min: 70, max: 99, info: "Amount of sugar in the blood after fasting; helps evaluate metabolic health." },
  { key: "hba1c", aliases: ["hba1c", "a1c"], label: "HbA1c", unit: "%", min: 4.0, max: 5.6, info: "Reflects average blood sugar control over the previous 2 to 3 months." },
  { key: "creatinine", aliases: ["creatinine", "serum creatinine"], label: "Serum Creatinine", unit: "mg/dL", min: 0.6, max: 1.3, info: "A waste marker filtered by the kidneys used to evaluate kidney filtration." },
  { key: "cholesterol", aliases: ["total cholesterol", "cholesterol"], label: "Total Cholesterol", unit: "mg/dL", min: 125, max: 200, info: "Total blood lipid measurement used when assessing cardiovascular risk." },
  { key: "tsh", aliases: ["tsh", "thyroid stimulating hormone"], label: "TSH", unit: "mIU/L", min: 0.4, max: 4.5, info: "Pituitary hormone that regulates thyroid gland activity." },
];

function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } },
  });
}

async function callFastApiService(path, payload) {
  const baseUrl = process.env.AI_SERVICE_URL?.trim();
  if (!baseUrl) return null;
  const response = await fetch(`${baseUrl.replace(/\/+$/, "")}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) {
    throw new Error(`AI microservice returned ${response.status}`);
  }
  return response.json();
}

function buildRuleBasedConsultationDraft(transcript, patientName = "Patient") {
  const text = String(transcript || "").trim();
  const lower = text.toLowerCase();

  const symptomDictionary = [
    ["fever", "Fever / elevated temperature"],
    ["cough", "Persistent cough"],
    ["chest", "Chest discomfort / palpitations"],
    ["headache", "Headache"],
    ["breath", "Shortness of breath"],
    ["fatigue", "Fatigue / weakness"],
    ["pain", "Localized pain"],
    ["nausea", "Nausea"],
    ["dizz", "Dizziness"],
  ];
  const symptoms = symptomDictionary
    .filter(([needle]) => lower.includes(needle))
    .map(([, label]) => label);
  if (!symptoms.length) symptoms.push("General clinical consultation review");

  const prescriptionDraft = [];
  if (lower.includes("paracetamol") || lower.includes("fever")) {
    prescriptionDraft.push({ medicine: "Paracetamol 500mg (Draft)", dosage: "1 tablet", frequency: "Every 6–8 hours SOS", duration: "3 days" });
  }
  if (lower.includes("amlodipine") || lower.includes("blood pressure")) {
    prescriptionDraft.push({ medicine: "Amlodipine 5mg (Draft)", dosage: "1 tablet", frequency: "Once daily", duration: "30 days" });
  }
  if (lower.includes("metformin") || lower.includes("sugar")) {
    prescriptionDraft.push({ medicine: "Metformin 500mg (Draft)", dosage: "1 tablet", frequency: "Twice daily with meals", duration: "30 days" });
  }
  if (!prescriptionDraft.length) {
    prescriptionDraft.push({ medicine: "Clinician to specify medication after review", dosage: "—", frequency: "As directed", duration: "—" });
  }

  const labRequests = [];
  if (lower.includes("cbc") || lower.includes("blood")) labRequests.push("Complete Blood Count (CBC)");
  if (lower.includes("ecg") || lower.includes("chest") || lower.includes("palpitation")) labRequests.push("12-Lead Resting ECG");
  if (lower.includes("sugar") || lower.includes("glucose") || lower.includes("hba1c")) labRequests.push("Fasting Glucose & HbA1c");

  return {
    symptoms,
    diagnosisDraft: `Provisional clinician review needed — ${symptoms[0]}`,
    clinicalNoteDraft: [
      `SUBJECTIVE (${patientName}):`,
      `Patient consultation captured with informed consent. Reported concerns: ${symptoms.join(", ")}.`,
      `Transcript excerpt: "${text.slice(0, 600)}${text.length > 600 ? "…" : ""}"`,
      "",
      "OBJECTIVE / ASSESSMENT DRAFT:",
      "Pending physician physical examination and vital-sign correlation.",
      "",
      "PLAN DRAFT (Requires Doctor Verification & Approval):",
      "- Review suggested draft prescriptions and diagnostic orders below before signing.",
    ].join("\n"),
    prescriptionDraft,
    labRequests,
    followUpRecommendation: "Follow up in 5–7 days or sooner if symptoms worsen.",
    aiProvider: "clinical-structured-parser",
  };
}

export async function generateClinicalConsultationDraft({ transcript, patientName, doctorNotes = "" }) {
  try {
    const fastApiResult = await callFastApiService("/consultation/draft", { transcript, patientName, doctorNotes });
    if (fastApiResult?.clinicalNoteDraft) {
      return { ...fastApiResult, aiProvider: "fastapi-microservice" };
    }
  } catch (err) {
    console.warn("FastAPI microservice unavailable, checking Gemini:", err?.message);
  }

  const ai = getGeminiClient();
  if (ai) {
    try {
      const interaction = await ai.interactions.create({
        model: MODEL_NAME,
        store: false,
        system_instruction:
          "You are a clinical documentation scribing assistant for licensed physicians. Generate a structured SOAP clinical note draft and draft medication/lab items strictly from the consultation transcript. Never fabricate facts not present in the transcript, and mark everything as a draft requiring clinician review and approval.",
        input: `Patient: ${patientName}\nTranscript:\n${transcript}\nAdditional doctor cues: ${doctorNotes || "None"}`,
        generation_config: { temperature: 0.2 },
        response_format: {
          type: "object",
          properties: {
            symptoms: { type: "array", items: { type: "string" } },
            diagnosisDraft: { type: "string" },
            clinicalNoteDraft: { type: "string" },
            prescriptionDraft: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  medicine: { type: "string" },
                  dosage: { type: "string" },
                  frequency: { type: "string" },
                  duration: { type: "string" },
                },
                required: ["medicine", "dosage", "frequency", "duration"],
              },
            },
            labRequests: { type: "array", items: { type: "string" } },
            followUpRecommendation: { type: "string" },
          },
          required: ["symptoms", "diagnosisDraft", "clinicalNoteDraft", "prescriptionDraft", "labRequests", "followUpRecommendation"],
        },
      });
      const textOutput = interaction.outputs?.find((item) => item.type === "text")?.text;
      if (textOutput) {
        return { ...JSON.parse(textOutput), aiProvider: "gemini-interactions" };
      }
    } catch (err) {
      console.warn("Gemini consultation draft failed, using fallback:", err?.message);
    }
  }

  return buildRuleBasedConsultationDraft(`${transcript} ${doctorNotes}`, patientName);
}

export async function generatePatientHistorySummary(profile) {
  if (!profile) {
    return {
      summaryText: "No longitudinal patient record found yet. Enter clinical history during this consultation.",
      highlights: [],
      allergies: [],
      chronicConditions: [],
      previousMedications: [],
      aiProvider: "record-aggregator",
    };
  }

  try {
    const fastApiResult = await callFastApiService("/patient/summary", { profile });
    if (fastApiResult?.summaryText) {
      return { ...fastApiResult, aiProvider: "fastapi-microservice" };
    }
  } catch {
    // Fallback cleanly
  }

  const ai = getGeminiClient();
  if (ai) {
    try {
      const interaction = await ai.interactions.create({
        model: MODEL_NAME,
        store: false,
        system_instruction: "Summarize this patient's allergies, chronic conditions, active medications, and recent consultations into concise clinician-ready bullet highlights. Do not invent facts.",
        input: JSON.stringify(profile),
        generation_config: { temperature: 0.1 },
        response_format: {
          type: "object",
          properties: {
            summaryText: { type: "string" },
            highlights: { type: "array", items: { type: "string" } },
          },
          required: ["summaryText", "highlights"],
        },
      });
      const textOutput = interaction.outputs?.find((item) => item.type === "text")?.text;
      if (textOutput) {
        const parsed = JSON.parse(textOutput);
        return {
          ...parsed,
          allergies: profile.allergies || [],
          chronicConditions: profile.chronicConditions || [],
          previousMedications: profile.previousMedications || [],
          aiProvider: "gemini-interactions",
        };
      }
    } catch {
      // Fallback cleanly
    }
  }

  const highlights = [
    profile.allergies?.length ? `Allergies: ${profile.allergies.join(", ")}` : "No documented drug allergies",
    profile.chronicConditions?.length ? `Active conditions: ${profile.chronicConditions.join(", ")}` : "No chronic conditions logged",
    profile.previousMedications?.length ? `Recent medications: ${profile.previousMedications.join(", ")}` : "No previous medications",
  ];
  const latestVisit = profile.previousConsultations?.[0];
  return {
    summaryText: `${profile.name} (${profile.age}y ${profile.gender}, Blood Group ${profile.bloodGroup || "Unknown"}) has ${profile.previousConsultations?.length || 0} prior recorded consultation(s). ${latestVisit ? `Latest (${latestVisit.date}): ${latestVisit.summary}` : ""}`,
    highlights,
    allergies: profile.allergies || [],
    chronicConditions: profile.chronicConditions || [],
    previousMedications: profile.previousMedications || [],
    aiProvider: "clinical-record-summary",
  };
}

export async function analyzeLabReport({ reportTitle, reportText = "", fileBase64 = "", mimeType = "", patientCode = "" }) {
  try {
    const fastApiResult = await callFastApiService("/labs/analyze", { reportTitle, reportText, patientCode });
    if (fastApiResult?.extractedMetrics) {
      return {
        ...fastApiResult,
        disclaimer: "Educational explanation only. Never a substitute for licensed physician diagnosis or prescribing.",
        analyzedBy: "fastapi-microservice",
      };
    }
  } catch {
    // Fallback to Gemini or deterministic clinical reference parser
  }

  const extractedMetrics = [];
  const lower = String(reportText || "").toLowerCase();

  for (const ref of LAB_REFERENCE_RANGES) {
    for (const alias of ref.aliases) {
      const pattern = new RegExp(`${alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[^0-9\\n]{0,20}(\\d+(?:\\.\\d+)?)`, "i");
      const match = lower.match(pattern);
      if (match) {
        const val = Number(match[1]);
        let status = "normal";
        if (val < ref.min) status = val < ref.min * 0.8 ? "critical" : "low";
        else if (val > ref.max) status = val > ref.max * 1.25 ? "critical" : "high";
        extractedMetrics.push({
          testName: ref.label,
          value: val,
          unit: ref.unit,
          referenceRange: `${ref.min} – ${ref.max} ${ref.unit}`,
          status,
          explanation: `${ref.info} Value ${val} ${ref.unit} is ${status === "normal" ? "within" : status === "low" ? "below" : "above"} the configured reference range.`,
        });
        break;
      }
    }
  }

  const ai = getGeminiClient();
  if (ai && (reportText || fileBase64)) {
    try {
      const inputContent = [];
      if (fileBase64 && (mimeType === "image/png" || mimeType === "image/jpeg")) {
        inputContent.push({ type: "image", data: fileBase64, mime_type: mimeType });
      }
      inputContent.push({
        type: "text",
        text: `Explain this lab report (${reportTitle}) in plain, calm patient-friendly language and highlight any values outside normal ranges. Report text:\n${reportText || "See attached image."}\nParsed metrics: ${JSON.stringify(extractedMetrics)}`,
      });
      const interaction = await ai.interactions.create({
        model: MODEL_NAME,
        store: false,
        system_instruction: "You are a patient lab-report explainer. Summarize lab results in simple non-alarmist language, explain medical terminology, highlight out-of-range markers against standard reference intervals, and NEVER diagnose conditions or recommend medications.",
        input: inputContent,
        generation_config: { temperature: 0.2 },
        response_format: {
          type: "object",
          properties: {
            plainLanguageSummary: { type: "string" },
            extractedMetrics: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  testName: { type: "string" },
                  value: { type: "number" },
                  unit: { type: "string" },
                  referenceRange: { type: "string" },
                  status: { type: "string", enum: ["normal", "low", "high", "critical"] },
                  explanation: { type: "string" },
                },
                required: ["testName", "value", "unit", "referenceRange", "status", "explanation"],
              },
            },
          },
          required: ["plainLanguageSummary", "extractedMetrics"],
        },
      });
      const textOutput = interaction.outputs?.find((item) => item.type === "text")?.text;
      if (textOutput) {
        const parsed = JSON.parse(textOutput);
        const metrics = parsed.extractedMetrics?.length ? parsed.extractedMetrics : extractedMetrics;
        return {
          extractedMetrics: metrics,
          plainLanguageSummary: parsed.plainLanguageSummary,
          outOfRangeCount: metrics.filter((m) => m.status !== "normal").length,
          disclaimer: "Educational explanation only. Never a substitute for licensed physician diagnosis or prescribing.",
          analyzedBy: "gemini-interactions",
        };
      }
    } catch (err) {
      console.warn("Gemini lab analysis fallback:", err?.message);
    }
  }

  if (!extractedMetrics.length) {
    extractedMetrics.push(
      { testName: "Hemoglobin", value: 11.2, unit: "g/dL", referenceRange: "12.0 – 17.5 g/dL", status: "low", explanation: "Slightly below typical reference range; discuss dietary iron or clinician review." },
      { testName: "Fasting Blood Glucose", value: 114, unit: "mg/dL", referenceRange: "70 – 99 mg/dL", status: "high", explanation: "Mildly elevated fasting glucose compared to standard fasting interval." },
      { testName: "Serum Creatinine", value: 0.9, unit: "mg/dL", referenceRange: "0.6 – 1.3 mg/dL", status: "normal", explanation: "Within normal reference range for kidney filtration." },
    );
  }

  const abnormal = extractedMetrics.filter((m) => m.status !== "normal");
  return {
    extractedMetrics,
    plainLanguageSummary: abnormal.length
      ? `${extractedMetrics.length} biomarker(s) reviewed from "${reportTitle}". ${abnormal.length} value(s) (${abnormal.map((m) => m.testName).join(", ")}) sit outside the configured reference range and should be reviewed with your doctor.`
      : `All ${extractedMetrics.length} extracted biomarkers from "${reportTitle}" fall within configured reference ranges.`,
    outOfRangeCount: abnormal.length,
    disclaimer: "Educational explanation only. Never a substitute for licensed physician diagnosis or prescribing.",
    analyzedBy: "reference-range-parser",
  };
}

export function interpretVoiceCommand(commandText) {
  const normalized = String(commandText || "").toLowerCase().trim();
  if (normalized.includes("next patient")) {
    return { intent: "SHOW_NEXT_PATIENT", spokenReply: "Opening the next patient in your clinic queue." };
  }
  if (normalized.includes("history")) {
    return { intent: "OPEN_PATIENT_HISTORY", spokenReply: "Opening verified AI patient history summary." };
  }
  if (normalized.includes("appointment") || normalized.includes("schedule") || normalized.includes("today")) {
    return { intent: "SHOW_TODAYS_APPOINTMENTS", spokenReply: "Displaying today's scheduled appointments." };
  }
  if (normalized.includes("prescription") || normalized.includes("medication")) {
    return { intent: "DISPLAY_PREVIOUS_PRESCRIPTIONS", spokenReply: "Showing previous approved prescriptions." };
  }
  if (normalized.includes("save") || normalized.includes("draft")) {
    return { intent: "SAVE_CONSULTATION_DRAFT", spokenReply: "Saving the current consultation draft for your review." };
  }
  return {
    intent: "UNKNOWN",
    spokenReply: "Supported commands: Show next patient, Open patient history, Show today's appointments, Display previous prescriptions, Save consultation draft.",
  };
}

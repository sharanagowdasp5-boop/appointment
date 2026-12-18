import json
import os
import re
from typing import Any, List, Optional

from fastapi import FastAPI, HTTPException, UploadFile, File, Form
from pydantic import BaseModel, Field

try:
    from google import genai
except ImportError:  # pragma: no cover
    genai = None

app = FastAPI(
    title="MediFlow AI Clinical Microservice",
    version="1.0.0",
    description="Speech transcription, structured clinical note drafting, patient history summary, and educational lab report explanation service.",
)

GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")

LAB_REFERENCES = [
    ("hemoglobin", ["hemoglobin", "hb", "hgb"], "Hemoglobin", "g/dL", 12.0, 17.5, "Protein in red blood cells that carries oxygen."),
    ("wbc", ["wbc", "white blood cell", "leukocytes"], "White Blood Cell Count (WBC)", "10^3/uL", 4.0, 11.0, "Immune cells that respond to infection and inflammation."),
    ("platelets", ["platelets", "plt"], "Platelets", "10^3/uL", 150.0, 450.0, "Cell fragments needed for blood clotting."),
    ("glucose", ["fasting glucose", "glucose", "blood sugar", "fbs"], "Fasting Blood Glucose", "mg/dL", 70.0, 99.0, "Fasting blood sugar level."),
    ("hba1c", ["hba1c", "a1c"], "HbA1c", "%", 4.0, 5.6, "Average 3-month blood sugar indicator."),
    ("creatinine", ["creatinine", "serum creatinine"], "Serum Creatinine", "mg/dL", 0.6, 1.3, "Kidney filtration marker."),
]


class ConsultationDraftRequest(BaseModel):
    transcript: str = Field(..., min_length=5, max_length=16000)
    patientName: str = Field(default="Patient", max_length=120)
    doctorNotes: Optional[str] = Field(default="", max_length=2000)


class PatientSummaryRequest(BaseModel):
    profile: dict[str, Any]


class LabAnalyzeRequest(BaseModel):
    reportTitle: str = Field(default="Diagnostic Panel", max_length=200)
    reportText: str = Field(default="", max_length=16000)
    patientCode: Optional[str] = Field(default="", max_length=60)


def get_gemini_client():
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key or genai is None:
        return None
    return genai.Client(api_key=api_key)


@app.get("/health")
def health():
    return {
        "status": "ok",
        "service": "mediflow-ai-microservice",
        "geminiConfigured": bool(os.getenv("GEMINI_API_KEY", "").strip()),
    }


@app.post("/transcribe")
async def transcribe_audio(audio: UploadFile = File(...), language: str = Form("en-US")):
    raw = await audio.read()
    if not raw:
        raise HTTPException(status_code=400, detail="Empty audio upload.")
    # Hook for Whisper / Gemini multimodal transcription when configured
    client = get_gemini_client()
    if client:
        try:
            resp = client.models.generate_content(
                model=GEMINI_MODEL,
                contents=[
                    "Transcribe this clinical consultation audio verbatim without adding diagnoses.",
                    {"mime_type": audio.content_type or "audio/webm", "data": raw},
                ],
            )
            return {"transcript": resp.text.strip(), "language": language, "provider": "gemini-audio"}
        except Exception:
            pass
    return {
        "transcript": "",
        "language": language,
        "provider": "audio-received-configure-stt",
        "bytes": len(raw),
    }


@app.post("/consultation/draft")
def draft_consultation(req: ConsultationDraftRequest):
    client = get_gemini_client()
    if client:
        try:
            prompt = (
                "Generate STRICT JSON with keys: symptoms (list[str]), diagnosisDraft (str), "
                "clinicalNoteDraft (str SOAP note), prescriptionDraft (list[{medicine,dosage,frequency,duration}]), "
                "labRequests (list[str]), followUpRecommendation (str). "
                "Base ONLY on transcript; mark as draft requiring physician review.\n"
                f"Patient: {req.patientName}\nTranscript:\n{req.transcript}\nDoctor cues: {req.doctorNotes}"
            )
            resp = client.models.generate_content(model=GEMINI_MODEL, contents=prompt)
            match = re.search(r"\{.*\}", resp.text, re.DOTALL)
            if match:
                return json.loads(match.group(0))
        except Exception:
            pass

    lower = req.transcript.lower()
    symptoms: List[str] = []
    for kw, label in [
        ("fever", "Fever / pyrexia"),
        ("cough", "Cough"),
        ("chest", "Chest discomfort"),
        ("headache", "Headache"),
        ("fatigue", "Fatigue"),
    ]:
        if kw in lower:
            symptoms.append(label)
    if not symptoms:
        symptoms.append("General medical evaluation")

    return {
        "symptoms": symptoms,
        "diagnosisDraft": f"Provisional physician review — {symptoms[0]}",
        "clinicalNoteDraft": (
            f"SUBJECTIVE ({req.patientName}):\n{req.transcript[:500]}\n\n"
            "ASSESSMENT & PLAN (DRAFT — REQUIRES PHYSICIAN APPROVAL):\n"
            "- Correlate symptoms with vital signs and physical exam."
        ),
        "prescriptionDraft": [
            {
                "medicine": "Paracetamol 500mg (Draft)" if "fever" in lower else "Physician to confirm medication",
                "dosage": "1 tablet" if "fever" in lower else "—",
                "frequency": "SOS 6-8h" if "fever" in lower else "As directed",
                "duration": "3 days" if "fever" in lower else "—",
            }
        ],
        "labRequests": ["Complete Blood Count (CBC)"] if "blood" in lower or "fever" in lower else [],
        "followUpRecommendation": "Follow up in 5-7 days or earlier if symptoms worsen.",
    }


@app.post("/patient/summary")
def summarize_patient(req: PatientSummaryRequest):
    profile = req.profile or {}
    allergies = profile.get("allergies", [])
    conditions = profile.get("chronicConditions", [])
    meds = profile.get("previousMedications", [])
    consults = profile.get("previousConsultations", [])
    latest = consults[0]["summary"] if consults else "No prior notes."
    return {
        "summaryText": f"{profile.get('name', 'Patient')} ({profile.get('age', '—')}y): {latest}",
        "highlights": [
            f"Allergies: {', '.join(allergies) if allergies else 'None documented'}",
            f"Conditions: {', '.join(conditions) if conditions else 'None documented'}",
            f"Previous Meds: {', '.join(meds) if meds else 'None documented'}",
        ],
        "allergies": allergies,
        "chronicConditions": conditions,
        "previousMedications": meds,
    }


@app.post("/labs/analyze")
def analyze_labs(req: LabAnalyzeRequest):
    lower = (req.reportText or "").lower()
    metrics = []
    for _key, aliases, label, unit, low, high, info in LAB_REFERENCES:
        for alias in aliases:
            match = re.search(rf"{re.escape(alias)}[^0-9\n]{{0,20}}(\d+(?:\.\d+)?)", lower)
            if match:
                val = float(match.group(1))
                status = "normal"
                if val < low:
                    status = "critical" if val < low * 0.8 else "low"
                elif val > high:
                    status = "critical" if val > high * 1.25 else "high"
                metrics.append(
                    {
                        "testName": label,
                        "value": val,
                        "unit": unit,
                        "referenceRange": f"{low} – {high} {unit}",
                        "status": status,
                        "explanation": f"{info} Value {val} {unit} is {status} compared to reference ({low}–{high}).",
                    }
                )
                break

    abnormal = [m["testName"] for m in metrics if m["status"] != "normal"]
    summary = (
        f"Reviewed {len(metrics)} biomarker(s) in {req.reportTitle}. "
        + (f"Out-of-range markers for physician discussion: {', '.join(abnormal)}." if abnormal else "All parsed values are within reference ranges.")
    )
    return {
        "extractedMetrics": metrics,
        "plainLanguageSummary": summary,
        "outOfRangeCount": len(abnormal),
        "disclaimer": "Educational explanation only. Never a substitute for licensed physician diagnosis or prescribing.",
    }

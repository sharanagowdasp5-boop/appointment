import test from "node:test";
import assert from "node:assert/strict";

process.env.JWT_SECRET = process.env.JWT_SECRET || "test_secret_key_for_mediflow_suite_1234567890";

import {
  decryptPhi,
  encryptPhi,
  hashOtpCode,
  signQrCheckInToken,
  verifyQrCheckInToken,
} from "../src/helpers/phi-crypto.js";
import {
  analyzeLabReport,
  generateClinicalConsultationDraft,
  interpretVoiceCommand,
} from "../src/services/ai-clinical.js";
import { processVitalsTelemetry } from "../src/services/iot-mqtt.js";
import {
  getAlerts,
  saveConsultationDraft,
  updateAlertStatus,
} from "../src/services/mediflow-store.js";

test("PHI encryption/decryption round-trip and QR token HMAC verification", () => {
  const plaintext = "Patient reported fever for 2 days; Paracetamol 500mg SOS advised.";
  const encrypted = encryptPhi(plaintext);
  assert.ok(encrypted.startsWith("mfv1."));
  assert.notEqual(encrypted, plaintext);
  assert.equal(decryptPhi(encrypted), plaintext);

  const otpA = hashOtpCode("+91 98765-43210", "482910");
  const otpB = hashOtpCode("919876543210", "482910");
  assert.equal(otpA, otpB);

  const token = signQrCheckInToken({ patientCode: "MB-P-4411", queueToken: 15 });
  const verified = verifyQrCheckInToken(token);
  assert.equal(verified.patientCode, "MB-P-4411");
  assert.equal(verifyQrCheckInToken(`${token}tamper`), null);
});

test("AI Lab Report Assistant highlights out-of-range values and stays non-diagnostic", async () => {
  const result = await analyzeLabReport({
    reportTitle: "CBC + Fasting Metabolic",
    reportText: "Hemoglobin: 10.5 g/dL\nFasting Blood Glucose: 142 mg/dL\nSerum Creatinine: 0.9 mg/dL",
  });
  assert.ok(result.outOfRangeCount >= 2);
  assert.match(result.disclaimer, /Never a substitute for licensed physician diagnosis/i);
  const hb = result.extractedMetrics.find((m) => m.testName === "Hemoglobin");
  assert.equal(hb.status, "low");
});

test("Ambient consultation draft & voice command intent parsing", async () => {
  const draft = await generateClinicalConsultationDraft({
    transcript: "Patient has fever and cough for 3 days. Advised Paracetamol and CBC.",
    patientName: "Aarav Sharma",
  });
  assert.ok(draft.clinicalNoteDraft.includes("Aarav Sharma"));
  assert.ok(Array.isArray(draft.prescriptionDraft) && draft.prescriptionDraft.length > 0);

  const stored = await saveConsultationDraft({
    draftId: "CD-TEST-01",
    doctorUserId: "doc1",
    patientCode: "MB-P-1042",
    patientName: "Aarav Sharma",
    consentObtained: true,
    consentTimestamp: new Date().toISOString(),
    retentionHours: 24,
    recordingExpiresAt: new Date(Date.now() + 86400000).toISOString(),
    transcript: "Sensitive audio text",
    clinicalNoteDraft: draft.clinicalNoteDraft,
    diagnosisDraft: draft.diagnosisDraft,
    reviewStatus: "draft",
  });
  assert.equal(stored.transcript, "Sensitive audio text");

  assert.equal(interpretVoiceCommand("Please show next patient").intent, "SHOW_NEXT_PATIENT");
  assert.equal(interpretVoiceCommand("Open patient history").intent, "OPEN_PATIENT_HISTORY");
  assert.equal(interpretVoiceCommand("Save consultation draft").intent, "SAVE_CONSULTATION_DRAFT");
});

test("IoT vitals threshold breach triggers clinical alert with acknowledge and resolve lifecycle", async () => {
  const res = await processVitalsTelemetry(
    {
      deviceId: "ESP32-TEST-99",
      patientCode: "MB-P-9999",
      bedNumber: "ICU-99",
      heartRate: 146,
      spo2: 87,
      temperature: 39.4,
    },
    { dataSource: "esp32_mqtt" },
  );
  assert.equal(res.reading.dataSource, "esp32_mqtt");

  const active = getAlerts("active").filter((a) => a.deviceId === "ESP32-TEST-99");
  assert.ok(active.length >= 2);

  const acked = await updateAlertStatus(active[0].alertId, "acknowledged", "Dr. Tester");
  assert.equal(acked.status, "acknowledged");

  const resolved = await updateAlertStatus(active[0].alertId, "resolved", "Dr. Tester", "Oxygen adjusted");
  assert.equal(resolved.status, "resolved");
});

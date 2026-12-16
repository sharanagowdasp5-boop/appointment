import crypto from "node:crypto";
import mongoose from "mongoose";
import {
  ConsultationDraft,
  GuestBooking,
  GuestOtpSession,
  IotDevice,
  LabReportAnalysis,
  PhiAuditLog,
  SmartBedTelemetry,
  VitalAlert,
  VitalReading,
} from "../models/index.js";
import { decryptPhi, encryptPhi } from "../helpers/phi-crypto.js";

const MAX_READINGS_PER_DEVICE = 90;

const memoryStore = {
  initialized: false,
  simulatorEnabled: true,
  devices: new Map(),
  readings: new Map(),
  alerts: new Map(),
  beds: new Map(),
  consultations: new Map(),
  labAnalyses: new Map(),
  guestBookings: new Map(),
  otpSessions: new Map(),
  patientProfiles: new Map(),
  auditLogs: [],
  queueCounter: 14,
};

function isDbConnected() {
  return mongoose.connection.readyState === 1;
}

function generateWaveform(heartRate = 76, length = 36) {
  const points = [];
  for (let i = 0; i < length; i += 1) {
    const phase = i % 12;
    let mv = 0.04 * Math.sin(i * 0.4);
    if (phase === 2) mv = 0.14;
    else if (phase === 4) mv = -0.18;
    else if (phase === 5) mv = 1.05;
    else if (phase === 6) mv = -0.32;
    else if (phase === 8) mv = 0.28;
    const jitter = (Math.random() - 0.5) * 0.04;
    points.push(Number((mv * (heartRate / 76) + jitter).toFixed(3)));
  }
  return points;
}

export function ensureSeedState() {
  if (memoryStore.initialized) return;
  memoryStore.initialized = true;

  const now = new Date();
  const seedDevices = [
    {
      deviceId: "ESP32-ICU-101",
      label: "Bed ICU-101 Multi-Sensor Node",
      hospitalId: "medibook-central",
      patientCode: "MB-P-1042",
      patientName: "Aarav Sharma",
      bedNumber: "ICU-101",
      ward: "Cardiac ICU",
      sensors: ["MAX30102", "DS18B20", "AD8232"],
      status: "online",
      dataSource: "simulated",
      thresholds: { heartRateMin: 55, heartRateMax: 115, spo2Min: 93, temperatureMax: 37.9 },
      firmwareVersion: "mediflow-esp32-1.2.0",
      lastSeenAt: now,
    },
    {
      deviceId: "ESP32-WARD-204",
      label: "Bed W2-204 Vitals Monitor",
      hospitalId: "medibook-central",
      patientCode: "MB-P-1088",
      patientName: "Meera Nair",
      bedNumber: "W2-204",
      ward: "General Ward B",
      sensors: ["MAX30102", "DS18B20"],
      status: "online",
      dataSource: "simulated",
      thresholds: { heartRateMin: 50, heartRateMax: 120, spo2Min: 92, temperatureMax: 38.0 },
      firmwareVersion: "mediflow-esp32-1.2.0",
      lastSeenAt: now,
    },
    {
      deviceId: "ESP32-ER-003",
      label: "Bed ER-03 Triage Node",
      hospitalId: "medibook-central",
      patientCode: "MB-P-1109",
      patientName: "Rohan Verma",
      bedNumber: "ER-03",
      ward: "Emergency Observation",
      sensors: ["MAX30102", "DS18B20", "AD8232"],
      status: "online",
      dataSource: "simulated",
      thresholds: { heartRateMin: 50, heartRateMax: 125, spo2Min: 91, temperatureMax: 38.2 },
      firmwareVersion: "mediflow-esp32-1.2.0",
      lastSeenAt: now,
    },
  ];

  for (const device of seedDevices) {
    memoryStore.devices.set(device.deviceId, device);
    const history = [];
    for (let i = 15; i >= 0; i -= 1) {
      const hrBase = device.deviceId === "ESP32-ICU-101" ? 84 : device.deviceId === "ESP32-ER-003" ? 96 : 74;
      const spo2Base = device.deviceId === "ESP32-ICU-101" ? 97 : device.deviceId === "ESP32-ER-003" ? 95 : 98;
      const tempBase = device.deviceId === "ESP32-ER-003" ? 37.5 : 36.8;
      const heartRate = Math.round(hrBase + Math.sin(i * 0.5) * 4);
      history.push({
        deviceId: device.deviceId,
        patientCode: device.patientCode,
        bedNumber: device.bedNumber,
        heartRate,
        spo2: Math.min(100, Math.round(spo2Base + Math.cos(i * 0.4))),
        temperature: Number((tempBase + Math.sin(i * 0.3) * 0.15).toFixed(1)),
        ecgWaveform: device.sensors.includes("AD8232") ? generateWaveform(heartRate) : [],
        dataSource: "simulated",
        recordedAt: new Date(now.getTime() - i * 4000).toISOString(),
      });
    }
    memoryStore.readings.set(device.deviceId, history);
  }

  const seedBeds = [
    { bedNumber: "ICU-101", ward: "Cardiac ICU", bedType: "icu", occupied: true, sensorId: "BED-SEN-101", patientCode: "MB-P-1042", dataSource: "simulated", lastChangedAt: now.toISOString() },
    { bedNumber: "ICU-102", ward: "Cardiac ICU", bedType: "icu", occupied: false, sensorId: "BED-SEN-102", patientCode: "", dataSource: "simulated", lastChangedAt: now.toISOString() },
    { bedNumber: "ICU-103", ward: "Neuro ICU", bedType: "icu", occupied: true, sensorId: "BED-SEN-103", patientCode: "MB-P-1071", dataSource: "simulated", lastChangedAt: now.toISOString() },
    { bedNumber: "W2-204", ward: "General Ward B", bedType: "general", occupied: true, sensorId: "BED-SEN-204", patientCode: "MB-P-1088", dataSource: "simulated", lastChangedAt: now.toISOString() },
    { bedNumber: "W2-205", ward: "General Ward B", bedType: "general", occupied: false, sensorId: "BED-SEN-205", patientCode: "", dataSource: "simulated", lastChangedAt: now.toISOString() },
    { bedNumber: "W2-206", ward: "General Ward B", bedType: "general", occupied: false, sensorId: "BED-SEN-206", patientCode: "", dataSource: "simulated", lastChangedAt: now.toISOString() },
    { bedNumber: "ER-03", ward: "Emergency Observation", bedType: "emergency", occupied: true, sensorId: "BED-SEN-303", patientCode: "MB-P-1109", dataSource: "simulated", lastChangedAt: now.toISOString() },
    { bedNumber: "ER-04", ward: "Emergency Observation", bedType: "emergency", occupied: false, sensorId: "BED-SEN-304", patientCode: "", dataSource: "simulated", lastChangedAt: now.toISOString() },
  ];
  for (const bed of seedBeds) memoryStore.beds.set(bed.bedNumber, bed);

  const seedProfiles = [
    {
      patientCode: "MB-P-1042",
      name: "Aarav Sharma",
      age: 58,
      gender: "Male",
      bloodGroup: "O+",
      allergies: ["Penicillin", "Sulfa drugs"],
      chronicConditions: ["Hypertension", "Mild Atrial Arrhythmia"],
      previousMedications: ["Amlodipine 5mg OD", "Aspirin 75mg OD", "Atorvastatin 20mg HS"],
      previousConsultations: [
        { date: "2026-11-18", clinician: "Dr. R. Mehta", summary: "BP controlled at 128/82 mmHg. Advised continued low-sodium diet and ECG follow-up." },
        { date: "2026-09-02", clinician: "Dr. R. Mehta", summary: "Reported occasional palpitations; Holter ordered, normal sinus rhythm with rare PACs." },
      ],
    },
    {
      patientCode: "MB-P-1088",
      name: "Meera Nair",
      age: 34,
      gender: "Female",
      bloodGroup: "A+",
      allergies: ["No known drug allergies"],
      chronicConditions: ["Iron-deficiency anemia", "Seasonal allergic rhinitis"],
      previousMedications: ["Ferrous ascorbate 100mg OD", "Folic acid 5mg OD"],
      previousConsultations: [
        { date: "2026-11-28", clinician: "Dr. S. Kulkarni", summary: "Hemoglobin improved from 9.8 to 11.4 g/dL after 6 weeks of oral iron therapy." },
      ],
    },
    {
      patientCode: "MB-P-1109",
      name: "Rohan Verma",
      age: 46,
      gender: "Male",
      bloodGroup: "B+",
      allergies: ["Ibuprofen (gastric sensitivity)"],
      chronicConditions: ["Type 2 Diabetes Mellitus"],
      previousMedications: ["Metformin 500mg BD", "Paracetamol 500mg SOS"],
      previousConsultations: [
        { date: "2026-12-02", clinician: "Dr. A. Kapoor", summary: "Febrile episode with mild dehydration; monitored in ER observation unit." },
      ],
    },
  ];
  for (const profile of seedProfiles) memoryStore.patientProfiles.set(profile.patientCode, profile);
}

export async function recordPhiAudit({ actorId, actorRole, action, resourceType, resourceId = "", patientCode = "", details = {} }) {
  ensureSeedState();
  const entry = {
    id: crypto.randomUUID(),
    actorId: String(actorId || "system"),
    actorRole: String(actorRole || "system"),
    action,
    resourceType,
    resourceId: String(resourceId || ""),
    patientCode: String(patientCode || ""),
    details,
    createdAt: new Date().toISOString(),
  };
  memoryStore.auditLogs.unshift(entry);
  if (memoryStore.auditLogs.length > 250) memoryStore.auditLogs.pop();

  if (isDbConnected()) {
    try {
      await PhiAuditLog.create({
        actorId: entry.actorId,
        actorRole: entry.actorRole,
        action: entry.action,
        resourceType: entry.resourceType,
        resourceId: entry.resourceId,
        patientCode: entry.patientCode,
        details: entry.details,
      });
    } catch (err) {
      console.warn("PhiAuditLog write skipped:", err?.message);
    }
  }
  return entry;
}

export function getAuditLogs(limit = 50) {
  ensureSeedState();
  return memoryStore.auditLogs.slice(0, limit);
}

export function isSimulatorEnabled() {
  ensureSeedState();
  return memoryStore.simulatorEnabled;
}

export function setSimulatorEnabled(enabled) {
  ensureSeedState();
  memoryStore.simulatorEnabled = Boolean(enabled);
  return memoryStore.simulatorEnabled;
}

export function getAllDevices() {
  ensureSeedState();
  return [...memoryStore.devices.values()];
}

export function getDevice(deviceId) {
  ensureSeedState();
  return memoryStore.devices.get(deviceId) || null;
}

export async function upsertDevice(deviceInput) {
  ensureSeedState();
  const existing = memoryStore.devices.get(deviceInput.deviceId);
  const merged = {
    sensors: ["MAX30102", "DS18B20"],
    thresholds: { heartRateMin: 50, heartRateMax: 120, spo2Min: 92, temperatureMax: 38.0 },
    status: "online",
    dataSource: "esp32_mqtt",
    ...existing,
    ...deviceInput,
    thresholds: {
      ...(existing?.thresholds || { heartRateMin: 50, heartRateMax: 120, spo2Min: 92, temperatureMax: 38.0 }),
      ...(deviceInput.thresholds || {}),
    },
    lastSeenAt: deviceInput.lastSeenAt || new Date(),
  };
  memoryStore.devices.set(merged.deviceId, merged);

  if (isDbConnected()) {
    try {
      await IotDevice.findOneAndUpdate({ deviceId: merged.deviceId }, { $set: merged }, { upsert: true, new: true });
    } catch (err) {
      console.warn("IotDevice upsert skipped:", err?.message);
    }
  }
  return merged;
}

export function getDeviceReadings(deviceId, limit = 30) {
  ensureSeedState();
  const rows = memoryStore.readings.get(deviceId) || [];
  return rows.slice(-limit);
}

export async function appendVitalReading(reading) {
  ensureSeedState();
  const entry = {
    ...reading,
    recordedAt: reading.recordedAt || new Date().toISOString(),
  };
  const existing = memoryStore.readings.get(entry.deviceId) || [];
  existing.push(entry);
  if (existing.length > MAX_READINGS_PER_DEVICE) {
    existing.splice(0, existing.length - MAX_READINGS_PER_DEVICE);
  }
  memoryStore.readings.set(entry.deviceId, existing);

  if (isDbConnected()) {
    try {
      await VitalReading.create(entry);
    } catch (err) {
      console.warn("VitalReading write skipped:", err?.message);
    }
  }
  return entry;
}

export function getAlerts(statusFilter = "") {
  ensureSeedState();
  const items = [...memoryStore.alerts.values()].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  return statusFilter ? items.filter((item) => item.status === statusFilter) : items;
}

export async function createOrUpdateAlert(alertInput) {
  ensureSeedState();
  // Avoid spamming identical active alerts for the same device + metric within 45s
  const existingActive = [...memoryStore.alerts.values()].find(
    (item) => item.deviceId === alertInput.deviceId && item.metric === alertInput.metric && item.status === "active",
  );
  if (existingActive) {
    existingActive.value = alertInput.value;
    existingActive.message = alertInput.message;
    existingActive.updatedAt = new Date().toISOString();
    return { alert: existingActive, isNew: false };
  }

  const alert = {
    alertId: `ALT-${crypto.randomBytes(4).toString("hex").toUpperCase()}`,
    status: "active",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...alertInput,
  };
  memoryStore.alerts.set(alert.alertId, alert);

  if (isDbConnected()) {
    try {
      await VitalAlert.create(alert);
    } catch (err) {
      console.warn("VitalAlert write skipped:", err?.message);
    }
  }
  return { alert, isNew: true };
}

export async function updateAlertStatus(alertId, status, actorName, resolutionNote = "") {
  ensureSeedState();
  const existing = memoryStore.alerts.get(alertId);
  if (!existing) return null;
  const now = new Date().toISOString();
  if (status === "acknowledged") {
    existing.status = "acknowledged";
    existing.acknowledgedBy = actorName;
    existing.acknowledgedAt = now;
  } else if (status === "resolved") {
    existing.status = "resolved";
    existing.resolvedBy = actorName;
    existing.resolvedAt = now;
    existing.resolutionNote = resolutionNote;
  }
  existing.updatedAt = now;
  memoryStore.alerts.set(alertId, existing);

  if (isDbConnected()) {
    try {
      await VitalAlert.findOneAndUpdate({ alertId }, { $set: existing });
    } catch (err) {
      console.warn("VitalAlert update skipped:", err?.message);
    }
  }
  return existing;
}

export function getSmartBeds() {
  ensureSeedState();
  return [...memoryStore.beds.values()];
}

export async function upsertSmartBed(bedInput) {
  ensureSeedState();
  const key = String(bedInput.bedNumber || "").toUpperCase();
  const existing = memoryStore.beds.get(key) || { bedNumber: key, ward: "General Ward", bedType: "general" };
  const merged = {
    ...existing,
    ...bedInput,
    bedNumber: key,
    lastChangedAt: new Date().toISOString(),
  };
  memoryStore.beds.set(key, merged);

  if (isDbConnected()) {
    try {
      await SmartBedTelemetry.findOneAndUpdate({ bedNumber: key }, { $set: merged }, { upsert: true });
    } catch (err) {
      console.warn("SmartBedTelemetry write skipped:", err?.message);
    }
  }
  return merged;
}

export function getPatientProfile(patientCode) {
  ensureSeedState();
  return memoryStore.patientProfiles.get(patientCode) || null;
}

export function listPatientProfiles() {
  ensureSeedState();
  return [...memoryStore.patientProfiles.values()];
}

export async function saveConsultationDraft(draft) {
  ensureSeedState();
  const stored = {
    ...draft,
    transcriptEncrypted: draft.transcript ? encryptPhi(draft.transcript) : draft.transcriptEncrypted || "",
  };
  delete stored.transcript;
  memoryStore.consultations.set(stored.draftId, stored);

  if (isDbConnected()) {
    try {
      await ConsultationDraft.findOneAndUpdate({ draftId: stored.draftId }, { $set: stored }, { upsert: true });
    } catch (err) {
      console.warn("ConsultationDraft save skipped:", err?.message);
    }
  }
  return serializeConsultationDraft(stored);
}

export function serializeConsultationDraft(stored) {
  if (!stored) return null;
  const { transcriptEncrypted, ...rest } = stored;
  return {
    ...rest,
    transcript: stored.audioPurgedAt ? "[Recording purged per retention policy]" : decryptPhi(transcriptEncrypted || ""),
  };
}

export function getConsultationDraft(draftId) {
  ensureSeedState();
  const stored = memoryStore.consultations.get(draftId);
  return serializeConsultationDraft(stored);
}

export function listConsultationDrafts(doctorUserId = "") {
  ensureSeedState();
  const items = [...memoryStore.consultations.values()]
    .filter((item) => !doctorUserId || item.doctorUserId === String(doctorUserId))
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  return items.map(serializeConsultationDraft);
}

export async function saveLabAnalysis(analysis) {
  ensureSeedState();
  memoryStore.labAnalyses.set(analysis.analysisId, analysis);

  if (isDbConnected()) {
    try {
      await LabReportAnalysis.create(analysis);
    } catch (err) {
      console.warn("LabReportAnalysis save skipped:", err?.message);
    }
  }
  return analysis;
}

export function listLabAnalyses(patientCode = "") {
  ensureSeedState();
  return [...memoryStore.labAnalyses.values()]
    .filter((item) => !patientCode || item.patientCode === patientCode)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

export async function saveOtpSession(phoneIdentity, sessionData) {
  ensureSeedState();
  memoryStore.otpSessions.set(phoneIdentity, sessionData);
  if (isDbConnected()) {
    try {
      await GuestOtpSession.findOneAndUpdate({ phoneIdentity }, { $set: sessionData }, { upsert: true });
    } catch (err) {
      console.warn("GuestOtpSession save skipped:", err?.message);
    }
  }
  return sessionData;
}

export async function getOtpSession(phoneIdentity) {
  ensureSeedState();
  if (memoryStore.otpSessions.has(phoneIdentity)) {
    return memoryStore.otpSessions.get(phoneIdentity);
  }
  if (isDbConnected()) {
    try {
      return await GuestOtpSession.findOne({ phoneIdentity }).lean();
    } catch {
      return null;
    }
  }
  return null;
}

export function allocateGuestQueueToken() {
  ensureSeedState();
  memoryStore.queueCounter += 1;
  return memoryStore.queueCounter;
}

export async function saveGuestBooking(booking) {
  ensureSeedState();
  memoryStore.guestBookings.set(booking.patientCode, booking);
  if (isDbConnected()) {
    try {
      await GuestBooking.findOneAndUpdate({ patientCode: booking.patientCode }, { $set: booking }, { upsert: true });
    } catch (err) {
      console.warn("GuestBooking save skipped:", err?.message);
    }
  }
  return booking;
}

export async function getGuestBooking(patientCode) {
  ensureSeedState();
  if (memoryStore.guestBookings.has(patientCode)) {
    return memoryStore.guestBookings.get(patientCode);
  }
  if (isDbConnected()) {
    try {
      return await GuestBooking.findOne({ patientCode }).lean();
    } catch {
      return null;
    }
  }
  return null;
}

export function listGuestBookings() {
  ensureSeedState();
  return [...memoryStore.guestBookings.values()].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

export function buildSimulatedWaveform(heartRate) {
  return generateWaveform(heartRate, 36);
}

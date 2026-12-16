import { Router } from "express";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { User } from "../models/index.js";
import { AppError, asyncHandler, authorize, requireAuth, validate } from "../middleware/index.js";
import {
  getAllDevices,
  getAlerts,
  getAuditLogs,
  getDevice,
  getDeviceReadings,
  getSmartBeds,
  listConsultationDrafts,
  listGuestBookings,
  listLabAnalyses,
  recordPhiAudit,
  setSimulatorEnabled,
  updateAlertStatus,
  upsertDevice,
} from "../services/mediflow-store.js";
import {
  getMqttStatus,
  processSmartBedTelemetry,
  processVitalsTelemetry,
} from "../services/iot-mqtt.js";

const router = Router();
const STAFF_ROLES = ["doctor", "nurse", "hospital_admin", "staff_admin", "admin", "super_admin", "receptionist"];

async function resolveOptionalUser(request) {
  const token = request.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return null;
  try {
    const claims = jwt.verify(token, process.env.JWT_SECRET);
    if (!claims?.sub) return null;
    try {
      const user = await User.findById(claims.sub).select("name role hospital isActive");
      if (user && user.isActive) return user;
    } catch {
      return { _id: claims.sub, role: claims.role || "patient", name: claims.name || "User" };
    }
    return { _id: claims.sub, role: claims.role || "patient", name: claims.name || "User" };
  } catch {
    return null;
  }
}

const thresholdSchema = z.object({
  heartRateMin: z.number().min(30).max(120).optional(),
  heartRateMax: z.number().min(80).max(220).optional(),
  spo2Min: z.number().min(70).max(99).optional(),
  temperatureMax: z.number().min(36).max(42).optional(),
});

const simulatorSchema = z.object({
  enabled: z.boolean(),
});

const bedUpdateSchema = z.object({
  occupied: z.boolean(),
  patientCode: z.string().trim().max(60).optional(),
  ward: z.string().trim().max(80).optional(),
});

const alertResolveSchema = z.object({
  resolutionNote: z.string().trim().max(500).optional(),
});

router.get("/dashboard", asyncHandler(async (request, response) => {
  const viewer = await resolveOptionalUser(request);
  const canViewClinicalNames = Boolean(viewer && STAFF_ROLES.includes(viewer.role));

  const devices = getAllDevices().map((device) => ({
    ...device,
    patientName: canViewClinicalNames ? device.patientName : "Protected Patient",
  }));

  const readingsByDevice = {};
  for (const device of devices) {
    readingsByDevice[device.deviceId] = getDeviceReadings(device.deviceId, 36);
  }

  return response.json({
    devices,
    readingsByDevice,
    alerts: getAlerts(),
    beds: getSmartBeds(),
    mqttStatus: getMqttStatus(),
    disclaimer: "Prototype sensor readings (MAX30102 / DS18B20 / AD8232) are for clinical demonstration and research workflows only and must not replace certified medical-grade bedside monitors.",
  });
}));

router.post("/telemetry", asyncHandler(async (request, response) => {
  const configuredIngestKey = process.env.IOT_INGEST_KEY?.trim();
  const providedIngestKey = request.get("x-iot-device-key")?.trim();

  let authorized = Boolean(configuredIngestKey && providedIngestKey && configuredIngestKey === providedIngestKey);
  if (!authorized) {
    const user = await resolveOptionalUser(request);
    if (user && STAFF_ROLES.includes(user.role)) {
      authorized = true;
    }
  }
  if (!authorized) {
    throw new AppError(401, "Valid IoT device key or clinical staff authentication is required.");
  }

  if (typeof request.body?.occupied === "boolean" && request.body?.bedNumber) {
    const bed = await processSmartBedTelemetry(request.body, {
      dataSource: providedIngestKey ? "esp32_mqtt" : "simulated",
    });
    return response.status(202).json({ success: true, bed });
  }

  const result = await processVitalsTelemetry(request.body, {
    dataSource: providedIngestKey ? "esp32_mqtt" : "simulated",
  });
  return response.status(202).json({ success: true, ...result });
}));

router.patch(
  "/devices/:deviceId/thresholds",
  requireAuth,
  authorize("doctor", "nurse", "hospital_admin", "staff_admin", "admin", "super_admin"),
  validate(thresholdSchema),
  asyncHandler(async (request, response) => {
    const existing = getDevice(request.params.deviceId);
    if (!existing) throw new AppError(404, "IoT monitoring node not found.");
    const nextMin = request.body.heartRateMin ?? existing.thresholds.heartRateMin;
    const nextMax = request.body.heartRateMax ?? existing.thresholds.heartRateMax;
    if (nextMin >= nextMax) {
      throw new AppError(400, "Minimum heart rate threshold must be lower than maximum threshold.");
    }
    const updated = await upsertDevice({
      deviceId: existing.deviceId,
      thresholds: { ...existing.thresholds, ...request.body },
      dataSource: existing.dataSource,
    });
    request.app.locals.io?.to("iot-monitoring").emit("iot:device-status", { device: updated });
    await recordPhiAudit({
      actorId: request.user._id,
      actorRole: request.user.role,
      action: "UPDATE_IOT_THRESHOLDS",
      resourceType: "IotDevice",
      resourceId: existing.deviceId,
      patientCode: existing.patientCode,
      details: request.body,
    });
    return response.json({ device: updated });
  }),
);

router.post(
  "/alerts/:alertId/acknowledge",
  requireAuth,
  authorize(...STAFF_ROLES),
  asyncHandler(async (request, response) => {
    const alert = await updateAlertStatus(
      request.params.alertId,
      "acknowledged",
      request.user.name || request.user.email || request.user.role,
    );
    if (!alert) throw new AppError(404, "Vital alert was not found.");
    request.app.locals.io?.to("iot-monitoring").emit("iot:alert-updated", { alert });
    await recordPhiAudit({
      actorId: request.user._id,
      actorRole: request.user.role,
      action: "ACKNOWLEDGE_VITAL_ALERT",
      resourceType: "VitalAlert",
      resourceId: alert.alertId,
      patientCode: alert.patientCode,
    });
    return response.json({ alert });
  }),
);

router.post(
  "/alerts/:alertId/resolve",
  requireAuth,
  authorize(...STAFF_ROLES),
  validate(alertResolveSchema),
  asyncHandler(async (request, response) => {
    const alert = await updateAlertStatus(
      request.params.alertId,
      "resolved",
      request.user.name || request.user.email || request.user.role,
      request.body.resolutionNote || "Clinician reviewed and cleared alert.",
    );
    if (!alert) throw new AppError(404, "Vital alert was not found.");
    request.app.locals.io?.to("iot-monitoring").emit("iot:alert-updated", { alert });
    await recordPhiAudit({
      actorId: request.user._id,
      actorRole: request.user.role,
      action: "RESOLVE_VITAL_ALERT",
      resourceType: "VitalAlert",
      resourceId: alert.alertId,
      patientCode: alert.patientCode,
      details: { resolutionNote: alert.resolutionNote },
    });
    return response.json({ alert });
  }),
);

router.post(
  "/simulator",
  requireAuth,
  authorize(...STAFF_ROLES),
  validate(simulatorSchema),
  asyncHandler(async (request, response) => {
    const simulatorEnabled = setSimulatorEnabled(request.body.enabled);
    request.app.locals.io?.to("iot-monitoring").emit("iot:simulator-status", { simulatorEnabled });
    return response.json({ simulatorEnabled, mqttStatus: getMqttStatus() });
  }),
);

router.patch(
  "/beds/:bedNumber",
  requireAuth,
  authorize(...STAFF_ROLES),
  validate(bedUpdateSchema),
  asyncHandler(async (request, response) => {
    const bed = await processSmartBedTelemetry(
      {
        bedNumber: request.params.bedNumber,
        occupied: request.body.occupied,
        patientCode: request.body.occupied ? (request.body.patientCode || "MB-P-WARD") : "",
        ...(request.body.ward ? { ward: request.body.ward } : {}),
      },
      { dataSource: "simulated" },
    );
    return response.json({ bed });
  }),
);

router.get(
  "/overview",
  requireAuth,
  authorize(...STAFF_ROLES),
  asyncHandler(async (_request, response) => {
    const devices = getAllDevices();
    const beds = getSmartBeds();
    const alerts = getAlerts();
    const drafts = listConsultationDrafts();
    const guestBookings = listGuestBookings();
    const labAnalyses = listLabAnalyses();

    return response.json({
      iotStats: {
        totalDevices: devices.length,
        onlineDevices: devices.filter((d) => d.status === "online").length,
        offlineDevices: devices.filter((d) => d.status !== "online").length,
        activeAlerts: alerts.filter((a) => a.status === "active").length,
        acknowledgedAlerts: alerts.filter((a) => a.status === "acknowledged").length,
      },
      bedStats: {
        totalBeds: beds.length,
        occupiedBeds: beds.filter((b) => b.occupied).length,
        availableBeds: beds.filter((b) => !b.occupied).length,
      },
      aiStats: {
        totalConsultationDrafts: drafts.length,
        approvedConsultations: drafts.filter((d) => d.reviewStatus === "approved").length,
        pendingReviewDrafts: drafts.filter((d) => d.reviewStatus === "draft").length,
        labReportsAnalyzed: labAnalyses.length,
        guestVisitsToday: guestBookings.length,
      },
      mqttStatus: getMqttStatus(),
      recentAuditLogs: getAuditLogs(20),
    });
  }),
);

export default router;

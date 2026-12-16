import crypto from "node:crypto";
import { Router } from "express";
import jwt from "jsonwebtoken";
import multer from "multer";
import { z } from "zod";
import { User } from "../models/index.js";
import { AppError, asyncHandler, authorize, requireAuth, validate } from "../middleware/index.js";
import {
  analyzeLabReport,
  generateClinicalConsultationDraft,
  generatePatientHistorySummary,
  interpretVoiceCommand,
} from "../services/ai-clinical.js";
import {
  getConsultationDraft,
  getGuestBooking,
  getPatientProfile,
  listConsultationDrafts,
  listGuestBookings,
  listLabAnalyses,
  listPatientProfiles,
  recordPhiAudit,
  saveConsultationDraft,
  saveLabAnalysis,
} from "../services/mediflow-store.js";

const router = Router();

const labUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

function isValidLabReportFile(file) {
  if (!file) return true;
  const signatures = {
    "application/pdf": Buffer.from("%PDF-"),
    "image/jpeg": Buffer.from([0xff, 0xd8, 0xff]),
    "image/png": Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  };
  const signature = signatures[file.mimetype];
  return Boolean(signature && file.buffer.subarray(0, signature.length).equals(signature));
}

async function resolveOptionalUser(request) {
  const token = request.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return null;
  try {
    const claims = jwt.verify(token, process.env.JWT_SECRET);
    if (!claims?.sub) return null;
    try {
      const user = await User.findById(claims.sub).select("name role isActive");
      if (user && user.isActive) return user;
    } catch {
      return { _id: claims.sub, role: claims.role || "patient", name: claims.name || "User" };
    }
    return { _id: claims.sub, role: claims.role || "patient", name: claims.name || "User" };
  } catch {
    return null;
  }
}

const draftConsultationSchema = z.object({
  patientCode: z.string().trim().min(2).max(60),
  patientName: z.string().trim().min(1).max(120),
  appointmentId: z.string().trim().max(80).optional(),
  transcript: z.string().trim().min(10, "Please capture or enter consultation speech before generating a clinical draft.").max(12000),
  doctorNotes: z.string().trim().max(2000).optional(),
  consentObtained: z.boolean(),
  retentionHours: z.number().int().min(1).max(168).default(24),
});

const approveDraftSchema = z.object({
  clinicalNoteDraft: z.string().trim().min(10).max(8000),
  diagnosisDraft: z.string().trim().min(2).max(1000),
  prescriptionDraft: z.array(z.object({
    medicine: z.string().trim().min(1).max(160),
    dosage: z.string().trim().min(1).max(80),
    frequency: z.string().trim().min(1).max(80),
    duration: z.string().trim().min(1).max(80),
  })).max(20).default([]),
  labRequests: z.array(z.string().trim().min(1).max(160)).max(20).default([]),
  followUpRecommendation: z.string().trim().max(500).default(""),
});

const voiceCommandSchema = z.object({
  commandText: z.string().trim().min(2).max(300),
  patientCode: z.string().trim().max(60).optional(),
});

router.get(
  "/patients",
  requireAuth,
  authorize("doctor", "nurse", "staff_admin", "admin", "super_admin", "hospital_admin"),
  asyncHandler(async (_request, response) => {
    return response.json({ patients: listPatientProfiles() });
  }),
);

router.get(
  "/patients/:patientCode/summary",
  requireAuth,
  authorize("doctor", "nurse", "staff_admin", "admin", "super_admin", "hospital_admin"),
  asyncHandler(async (request, response) => {
    const profile = getPatientProfile(request.params.patientCode);
    const summary = await generatePatientHistorySummary(profile);
    await recordPhiAudit({
      actorId: request.user._id,
      actorRole: request.user.role,
      action: "VIEW_AI_PATIENT_SUMMARY",
      resourceType: "PatientClinicalProfile",
      patientCode: request.params.patientCode,
    });
    return response.json({ patientCode: request.params.patientCode, profile, summary });
  }),
);

router.post(
  "/patients/:patientCode/verify-summary",
  requireAuth,
  authorize("doctor", "staff_admin", "admin", "super_admin"),
  asyncHandler(async (request, response) => {
    const profile = getPatientProfile(request.params.patientCode);
    if (!profile) throw new AppError(404, "Patient clinical record was not found.");
    profile.summaryVerifiedBy = request.user.name || request.user.email || "Doctor";
    profile.summaryVerifiedAt = new Date().toISOString();
    await recordPhiAudit({
      actorId: request.user._id,
      actorRole: request.user.role,
      action: "VERIFY_AI_PATIENT_SUMMARY",
      resourceType: "PatientClinicalProfile",
      patientCode: request.params.patientCode,
    });
    return response.json({ verified: true, verifiedBy: profile.summaryVerifiedBy, verifiedAt: profile.summaryVerifiedAt });
  }),
);

router.get(
  "/consultations",
  requireAuth,
  authorize("doctor", "staff_admin", "admin", "super_admin", "hospital_admin"),
  asyncHandler(async (request, response) => {
    const filterByDoctor = request.user.role === "doctor" ? "" : "";
    return response.json({ drafts: listConsultationDrafts(filterByDoctor) });
  }),
);

router.post(
  "/consultations/draft",
  requireAuth,
  authorize("doctor", "staff_admin", "admin", "super_admin", "hospital_admin"),
  validate(draftConsultationSchema),
  asyncHandler(async (request, response) => {
    const { patientCode, patientName, appointmentId, transcript, doctorNotes, consentObtained, retentionHours } = request.body;
    if (!consentObtained) {
      throw new AppError(400, "Informed patient consent is mandatory before capturing or generating an ambient consultation note.");
    }

    const aiDraft = await generateClinicalConsultationDraft({
      transcript,
      patientName,
      doctorNotes,
    });

    const now = new Date();
    const recordingExpiresAt = new Date(now.getTime() + retentionHours * 3600 * 1000).toISOString();
    const draft = await saveConsultationDraft({
      draftId: `CD-${crypto.randomBytes(4).toString("hex").toUpperCase()}`,
      doctorUserId: String(request.user._id),
      doctorName: request.user.name || "Attending Physician",
      patientCode,
      patientName,
      appointmentId: appointmentId || "",
      consentObtained: true,
      consentTimestamp: now.toISOString(),
      retentionHours,
      recordingExpiresAt,
      audioPurgedAt: null,
      transcript,
      symptoms: aiDraft.symptoms || [],
      diagnosisDraft: aiDraft.diagnosisDraft,
      clinicalNoteDraft: aiDraft.clinicalNoteDraft,
      prescriptionDraft: aiDraft.prescriptionDraft || [],
      labRequests: aiDraft.labRequests || [],
      followUpRecommendation: aiDraft.followUpRecommendation || "",
      aiProvider: aiDraft.aiProvider,
      reviewStatus: "draft",
      createdAt: now.toISOString(),
    });

    await recordPhiAudit({
      actorId: request.user._id,
      actorRole: request.user.role,
      action: "CREATE_AMBIENT_CONSULTATION_DRAFT",
      resourceType: "ConsultationDraft",
      resourceId: draft.draftId,
      patientCode,
      details: { aiProvider: aiDraft.aiProvider, retentionHours },
    });

    return response.status(201).json({ draft });
  }),
);

router.post(
  "/consultations/:draftId/approve",
  requireAuth,
  authorize("doctor", "staff_admin", "admin", "super_admin"),
  validate(approveDraftSchema),
  asyncHandler(async (request, response) => {
    const existing = getConsultationDraft(request.params.draftId);
    if (!existing) throw new AppError(404, "Consultation draft was not found.");

    const updated = await saveConsultationDraft({
      ...existing,
      ...request.body,
      reviewStatus: "approved",
      approvedBy: request.user.name || request.user.email || "Licensed Physician",
      approvedAt: new Date().toISOString(),
    });

    await recordPhiAudit({
      actorId: request.user._id,
      actorRole: request.user.role,
      action: "APPROVE_CONSULTATION_NOTE_AND_RX",
      resourceType: "ConsultationDraft",
      resourceId: existing.draftId,
      patientCode: existing.patientCode,
    });

    return response.json({ draft: updated });
  }),
);

router.post(
  "/consultations/:draftId/purge-audio",
  requireAuth,
  authorize("doctor", "staff_admin", "admin", "super_admin"),
  asyncHandler(async (request, response) => {
    const existing = getConsultationDraft(request.params.draftId);
    if (!existing) throw new AppError(404, "Consultation draft was not found.");

    const updated = await saveConsultationDraft({
      ...existing,
      transcript: "",
      transcriptEncrypted: "",
      audioPurgedAt: new Date().toISOString(),
    });

    await recordPhiAudit({
      actorId: request.user._id,
      actorRole: request.user.role,
      action: "PURGE_CONSULTATION_RECORDING",
      resourceType: "ConsultationDraft",
      resourceId: existing.draftId,
      patientCode: existing.patientCode,
    });

    return response.json({ draft: updated });
  }),
);

router.post(
  "/voice-command",
  requireAuth,
  authorize("doctor", "staff_admin", "admin", "super_admin"),
  validate(voiceCommandSchema),
  asyncHandler(async (request, response) => {
    const parsed = interpretVoiceCommand(request.body.commandText);
    const profiles = listPatientProfiles();
    const targetCode = request.body.patientCode || profiles[0]?.patientCode || "MB-P-1042";
    const profile = getPatientProfile(targetCode);
    const drafts = listConsultationDrafts();
    const guestBookings = listGuestBookings();

    let payload = {};
    if (parsed.intent === "SHOW_NEXT_PATIENT") {
      payload = { nextPatient: profile, guestQueue: guestBookings[0] || null };
    } else if (parsed.intent === "OPEN_PATIENT_HISTORY") {
      payload = { patientCode: targetCode, summary: await generatePatientHistorySummary(profile) };
    } else if (parsed.intent === "SHOW_TODAYS_APPOINTMENTS") {
      payload = { queueCount: profiles.length + guestBookings.length, patients: profiles, guestBookings };
    } else if (parsed.intent === "DISPLAY_PREVIOUS_PRESCRIPTIONS") {
      payload = {
        previousMedications: profile?.previousMedications || [],
        approvedDrafts: drafts.filter((d) => d.reviewStatus === "approved" && (!request.body.patientCode || d.patientCode === targetCode)),
      };
    }

    return response.json({ ...parsed, payload });
  }),
);

router.get("/labs", asyncHandler(async (request, response) => {
  const user = await resolveOptionalUser(request);
  const patientCode = String(request.query.patientCode || "").trim();
  if (!user && !patientCode) {
    throw new AppError(401, "Sign in or provide a patient reference code to view lab analyses.");
  }
  return response.json({ analyses: listLabAnalyses(patientCode) });
}));

router.post(
  "/labs/analyze",
  labUpload.single("reportFile"),
  asyncHandler(async (request, response) => {
    const user = await resolveOptionalUser(request);
    const patientCode = String(request.body?.patientCode || "").trim() || "MB-P-1042";
    if (!user && !(await getGuestBooking(patientCode))) {
      throw new AppError(401, "Sign in or use a verified guest Patient ID to run AI lab analysis.");
    }

    if (request.file && !isValidLabReportFile(request.file)) {
      throw new AppError(400, "Invalid lab report file. Only genuine PDF, JPEG, or PNG files up to 5 MB are accepted.");
    }

    const reportTitle = String(request.body?.reportTitle || request.file?.originalname || "Diagnostic Lab Panel").trim().slice(0, 180);
    const reportText = String(request.body?.reportText || "").trim().slice(0, 12000);
    if (!reportText && !request.file) {
      throw new AppError(400, "Please upload a PDF/image report or paste lab values to analyze.");
    }

    const analysisResult = await analyzeLabReport({
      reportTitle,
      reportText,
      fileBase64: request.file ? request.file.buffer.toString("base64") : "",
      mimeType: request.file?.mimetype || "",
      patientCode,
    });

    const saved = await saveLabAnalysis({
      analysisId: `LAB-${crypto.randomBytes(4).toString("hex").toUpperCase()}`,
      patientCode,
      uploadedBy: user?.name || user?.email || `Guest (${patientCode})`,
      reportTitle,
      ...analysisResult,
      createdAt: new Date().toISOString(),
    });

    if (user) {
      await recordPhiAudit({
        actorId: user._id,
        actorRole: user.role,
        action: "ANALYZE_LAB_REPORT",
        resourceType: "LabReportAnalysis",
        resourceId: saved.analysisId,
        patientCode,
        details: { outOfRangeCount: saved.outOfRangeCount },
      });
    }

    return response.status(201).json({ analysis: saved });
  }),
);

export default router;

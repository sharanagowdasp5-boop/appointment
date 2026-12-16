import crypto from "node:crypto";
import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { AppError, asyncHandler, validate } from "../middleware/index.js";
import { hashOtpCode, signQrCheckInToken, verifyQrCheckInToken } from "../helpers/phi-crypto.js";
import {
  allocateGuestQueueToken,
  getGuestBooking,
  getOtpSession,
  listConsultationDrafts,
  listGuestBookings,
  listLabAnalyses,
  saveGuestBooking,
  saveOtpSession,
} from "../services/mediflow-store.js";

const router = Router();

const otpLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 8,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { message: "Too many OTP requests. Please wait a few minutes and try again." },
});

const sendOtpSchema = z.object({
  phone: z.string().trim().min(8, "Please enter a valid mobile number.").max(25),
});

const verifyOtpSchema = z.object({
  phone: z.string().trim().min(8).max(25),
  otp: z.string().trim().regex(/^\d{6}$/, "Please enter the 6-digit verification code."),
});

const guestBookingSchema = z.object({
  fullName: z.string().trim().min(2, "Please enter patient name.").max(100),
  phone: z.string().trim().min(8).max(25),
  email: z.string().trim().email().optional().or(z.literal("")),
  age: z.number().int().min(1).max(120).optional(),
  doctorId: z.string().trim().min(1).max(80),
  doctorName: z.string().trim().min(2).max(120),
  hospitalName: z.string().trim().min(2).max(160),
  date: z.string().trim().min(8).max(20),
  slot: z.string().trim().min(3).max(20),
  reasonForVisit: z.string().trim().max(1000).optional(),
  verificationToken: z.string().trim().min(16),
});

const checkInSchema = z.object({
  qrToken: z.string().trim().min(16),
});

function normalizePhoneIdentity(phone) {
  const digits = String(phone || "").replace(/\D/g, "");
  return digits.slice(-10) || digits;
}

function buildQueueEstimate(doctorId = "") {
  const active = listGuestBookings().filter(
    (b) => (!doctorId || b.doctorId === doctorId) && !["completed"].includes(b.status),
  );
  const activePatientsAhead = active.length + 2;
  const averageConsultMinutes = 11;
  const estimatedWaitMinutes = activePatientsAhead * averageConsultMinutes;
  const delayed = activePatientsAhead >= 6;
  return {
    doctorId: doctorId || "general-opd",
    activePatientsAhead,
    averageConsultMinutes,
    estimatedWaitMinutes,
    delayStatus: delayed ? "Delayed (~15 mins behind schedule)" : "On Time",
    delayed,
    updatedAt: new Date().toISOString(),
  };
}

router.post("/otp/send", otpLimiter, validate(sendOtpSchema), asyncHandler(async (request, response) => {
  const phoneIdentity = normalizePhoneIdentity(request.body.phone);
  if (phoneIdentity.length < 8) {
    throw new AppError(400, "Please provide a valid mobile number with at least 8 digits.");
  }

  const otp = String(crypto.randomInt(100000, 999999));
  const expiresAt = new Date(Date.now() + 5 * 60 * 1000);
  await saveOtpSession(phoneIdentity, {
    phoneIdentity,
    otpHash: hashOtpCode(phoneIdentity, otp),
    attempts: 0,
    expiresAt: expiresAt.toISOString(),
    verified: false,
    verificationToken: "",
  });

  const isProdSms = process.env.NODE_ENV === "production" && Boolean(process.env.SMS_PROVIDER_KEY);
  return response.json({
    success: true,
    phoneIdentity,
    expiresInSeconds: 300,
    message: isProdSms
      ? "A 6-digit verification code has been sent to your mobile number."
      : "Mobile OTP generated in demo verification mode (enter the code displayed below).",
    ...(!isProdSms ? { sandboxOtp: otp } : {}),
  });
}));

router.post("/otp/verify", otpLimiter, validate(verifyOtpSchema), asyncHandler(async (request, response) => {
  const phoneIdentity = normalizePhoneIdentity(request.body.phone);
  const session = await getOtpSession(phoneIdentity);
  if (!session) {
    throw new AppError(400, "No active verification code found. Please request a new OTP.");
  }
  if (new Date(session.expiresAt).getTime() < Date.now()) {
    throw new AppError(400, "Verification code expired. Please request a new OTP.");
  }
  if ((session.attempts || 0) >= 5) {
    throw new AppError(429, "Maximum OTP attempts reached. Please request a new verification code.");
  }

  const candidateHash = hashOtpCode(phoneIdentity, request.body.otp);
  const expectedBuf = Buffer.from(session.otpHash, "hex");
  const candidateBuf = Buffer.from(candidateHash, "hex");
  const matches = expectedBuf.length === candidateBuf.length && crypto.timingSafeEqual(expectedBuf, candidateBuf);

  if (!matches) {
    await saveOtpSession(phoneIdentity, { ...session, attempts: (session.attempts || 0) + 1 });
    throw new AppError(400, "Incorrect 6-digit OTP code. Please try again.");
  }

  const verificationToken = crypto.randomBytes(24).toString("hex");
  await saveOtpSession(phoneIdentity, {
    ...session,
    verified: true,
    verificationToken,
  });

  return response.json({
    verified: true,
    phoneIdentity,
    verificationToken,
  });
}));

router.post("/bookings", validate(guestBookingSchema), asyncHandler(async (request, response) => {
  const phoneIdentity = normalizePhoneIdentity(request.body.phone);
  const session = await getOtpSession(phoneIdentity);
  if (!session || !session.verified || session.verificationToken !== request.body.verificationToken) {
    throw new AppError(401, "Mobile OTP verification is required before confirming a guest appointment.");
  }

  const patientCode = `MB-P-${crypto.randomInt(2000, 9999)}`;
  const queueToken = allocateGuestQueueToken();
  const prediction = buildQueueEstimate(request.body.doctorId);

  const qrPayload = {
    patientCode,
    fullName: request.body.fullName,
    doctorId: request.body.doctorId,
    doctorName: request.body.doctorName,
    hospitalName: request.body.hospitalName,
    date: request.body.date,
    slot: request.body.slot,
    queueToken,
    issuedAt: new Date().toISOString(),
  };
  const qrToken = signQrCheckInToken(qrPayload);

  const booking = await saveGuestBooking({
    patientCode,
    fullName: request.body.fullName,
    phone: request.body.phone,
    email: request.body.email || "",
    age: request.body.age || undefined,
    doctorId: request.body.doctorId,
    doctorName: request.body.doctorName,
    hospitalName: request.body.hospitalName,
    date: request.body.date,
    slot: request.body.slot,
    reasonForVisit: request.body.reasonForVisit || "",
    queueToken,
    estimatedWaitMinutes: prediction.estimatedWaitMinutes,
    status: "confirmed",
    qrToken,
    verifiedAt: new Date().toISOString(),
    createdAt: new Date().toISOString(),
  });

  request.app.locals.io?.to("iot-monitoring").emit("queue:update", {
    doctorId: booking.doctorId,
    prediction,
    latestToken: booking.queueToken,
  });

  return response.status(201).json({
    booking,
    prediction,
    qrCheckInValue: JSON.stringify({ patientCode, queueToken, qrToken }),
  });
}));

router.get("/queue-prediction", asyncHandler(async (request, response) => {
  const doctorId = String(request.query.doctorId || "").trim();
  return response.json({ prediction: buildQueueEstimate(doctorId) });
}));

router.get("/bookings/:patientCode", asyncHandler(async (request, response) => {
  const code = String(request.params.patientCode || "").trim().toUpperCase();
  const booking = await getGuestBooking(code);
  if (!booking) throw new AppError(404, "No guest appointment found for this Patient ID.");

  const prediction = buildQueueEstimate(booking.doctorId);
  const prescriptions = listConsultationDrafts().filter(
    (d) => d.patientCode === code && d.reviewStatus === "approved",
  );
  const labSummaries = listLabAnalyses(code);

  return response.json({
    booking,
    prediction,
    prescriptions,
    labSummaries,
  });
}));

router.post("/check-in", validate(checkInSchema), asyncHandler(async (request, response) => {
  let rawToken = request.body.qrToken.trim();
  if (rawToken.startsWith("{")) {
    try {
      const parsedJson = JSON.parse(rawToken);
      if (parsedJson?.qrToken) rawToken = parsedJson.qrToken;
    } catch {
      // Fall through to signature check
    }
  }

  const decoded = verifyQrCheckInToken(rawToken);
  if (!decoded?.patientCode) {
    throw new AppError(400, "Invalid or tampered QR check-in token.");
  }
  const booking = await getGuestBooking(decoded.patientCode);
  if (!booking) {
    throw new AppError(404, "Appointment record for this QR code was not found.");
  }

  const updated = await saveGuestBooking({
    ...booking,
    status: "checked-in",
    checkedInAt: new Date().toISOString(),
    estimatedWaitMinutes: Math.max(5, (booking.estimatedWaitMinutes || 15) - 5),
  });

  const prediction = buildQueueEstimate(updated.doctorId);
  request.app.locals.io?.to("iot-monitoring").emit("queue:update", {
    doctorId: updated.doctorId,
    prediction,
    checkedInPatientCode: updated.patientCode,
  });

  return response.json({
    checkedIn: true,
    booking: updated,
    prediction,
    message: `Patient ${updated.fullName} (${updated.patientCode}) checked in — Token #${updated.queueToken}.`,
  });
}));

export default router;

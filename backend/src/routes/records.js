import { Router } from "express";
import crypto from "node:crypto";
import multer from "multer";
import { v2 as cloudinary } from "cloudinary";
import { z } from "zod";
import { Appointment, Doctor, MedicalRecord, Patient, Review } from "../models.js";
import { AppError, asyncHandler, authorize, requireAuth, validate } from "../middleware.js";

const router = Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_request, file, callback) => {
    if (!["application/pdf", "image/jpeg", "image/png"].includes(file.mimetype)) {
      return callback(new AppError(400, "Only PDF, JPEG, and PNG files are supported."));
    }
    return callback(null, true);
  },
});

if (process.env.CLOUDINARY_CLOUD_NAME) {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
  });
}

function encryptionKey() {
  const key = Buffer.from(process.env.MEDICAL_RECORD_ENCRYPTION_KEY || "", "base64");
  if (key.length !== 32) throw new AppError(503, "Secure medical record storage is not configured.");
  return key;
}

function encrypt(value) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const content = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return `v1.${iv.toString("base64")}.${cipher.getAuthTag().toString("base64")}.${content.toString("base64")}`;
}

function decrypt(value) {
  const [version, iv, tag, content] = value.split(".");
  if (version !== "v1" || !iv || !tag || !content) throw new AppError(500, "This medical record could not be opened.");
  try {
    const decipher = crypto.createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(iv, "base64"));
    decipher.setAuthTag(Buffer.from(tag, "base64"));
    return Buffer.concat([decipher.update(Buffer.from(content, "base64")), decipher.final()]).toString("utf8");
  } catch {
    throw new AppError(500, "This medical record could not be opened.");
  }
}

router.use(requireAuth);

router.get("/", asyncHandler(async (request, response) => {
  const filter = {};
  if (request.user.role === "patient") {
    const patient = await Patient.findOne({ user: request.user._id });
    if (!patient) throw new AppError(404, "Patient profile was not found.");
    filter.patient = patient._id;
  } else if (request.user.role === "doctor") {
    const doctor = await Doctor.findOne({ user: request.user._id });
    if (!doctor) throw new AppError(404, "Doctor profile was not found.");
    if (doctor.approvalStatus && doctor.approvalStatus !== "approved") throw new AppError(403, "Your doctor registration must be approved before viewing medical records.");
    filter.doctor = doctor._id;
  } else if (request.query.patientId) {
    filter.patient = request.query.patientId;
  }
  const records = await MedicalRecord.find(filter).select("+content").sort({ createdAt: -1 }).limit(100);
  return response.json({ records: records.map((record) => ({ id: record._id, patient: record.patient, doctor: record.doctor, appointment: record.appointment, recordType: record.recordType, title: record.title, content: decrypt(record.content), createdAt: record.createdAt })) });
}));

router.post("/", authorize("doctor", "staff_admin", "admin", "super_admin", "hospital_admin"), validate(z.object({
  appointmentId: z.string().regex(/^[a-f\d]{24}$/i),
  recordType: z.enum(["note", "prescription", "lab-result", "document"]),
  title: z.string().trim().min(2).max(160),
  content: z.string().min(1).max(10000),
})), asyncHandler(async (request, response) => {
  const appointment = await Appointment.findOne({ _id: request.body.appointmentId, status: "completed" });
  if (!appointment) throw new AppError(404, "A completed appointment was not found.");
  if (request.user.role === "doctor") {
    const doctor = await Doctor.findOne({ user: request.user._id });
    if (!doctor || !doctor._id.equals(appointment.doctor)) throw new AppError(403, "You can only add records for your own patients.");
    if (doctor.approvalStatus && doctor.approvalStatus !== "approved") throw new AppError(403, "Your doctor registration must be approved before adding medical records.");
  }
  const record = await MedicalRecord.create({
    patient: appointment.patient,
    doctor: appointment.doctor,
    appointment: appointment._id,
    recordType: request.body.recordType,
    title: request.body.title,
    content: encrypt(request.body.content),
    createdBy: request.user._id,
  });
  return response.status(201).json({ record: { id: record._id, recordType: record.recordType, title: record.title, createdAt: record.createdAt } });
}));

router.post("/upload", authorize("patient", "doctor", "staff_admin", "admin", "super_admin", "hospital_admin"), upload.single("file"), asyncHandler(async (request, response) => {
  if (!request.file) throw new AppError(400, "A PDF, JPEG, or PNG file is required.");
  if (!process.env.CLOUDINARY_CLOUD_NAME || !process.env.CLOUDINARY_API_KEY || !process.env.CLOUDINARY_API_SECRET) {
    throw new AppError(503, "Secure document uploads are not configured.");
  }
  const uploaded = await new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream({
      folder: "medibook/medical-records",
      resource_type: "auto",
      access_mode: "authenticated",
    }, (error, result) => error ? reject(error) : resolve(result));
    stream.end(request.file.buffer);
  });
  return response.status(201).json({
    upload: {
      publicId: uploaded.public_id,
      secureUrl: uploaded.secure_url,
      bytes: uploaded.bytes,
      format: uploaded.format,
    },
  });
}));

export default router;

export const reviewsRouter = Router();
reviewsRouter.post("/", requireAuth, authorize("patient"), validate(z.object({
  appointmentId: z.string().regex(/^[a-f\d]{24}$/i),
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().max(1000).optional(),
})), asyncHandler(async (request, response) => {
  const patient = await Patient.findOne({ user: request.user._id });
  const appointment = await Appointment.findOne({ _id: request.body.appointmentId, patient: patient?._id, status: "completed" });
  if (!appointment) throw new AppError(404, "A completed appointment was not found.");
  const review = await Review.create({
    patient: patient._id,
    doctor: appointment.doctor,
    appointment: appointment._id,
    rating: request.body.rating,
    comment: request.body.comment,
  });
  const [average] = await Review.aggregate([
    { $match: { doctor: appointment.doctor } },
    { $group: { _id: "$doctor", rating: { $avg: "$rating" } } },
  ]);
  if (average) await Doctor.updateOne({ _id: appointment.doctor }, { $set: { rating: Math.round(average.rating * 10) / 10 } });
  return response.status(201).json({ review, rating: average?.rating });
}));

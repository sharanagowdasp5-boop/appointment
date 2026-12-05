import { Router } from "express";
import crypto from "node:crypto";
import multer from "multer";
import { v2 as cloudinary } from "cloudinary";
import { z } from "zod";
import { Appointment, Doctor, MedicalAccessLog, MedicalRecord, Patient, Review } from "../models.js";
import { AppError, asyncHandler, authorize, requireAuth, validate } from "../middleware.js";

const router = Router();
const fileCategories = ["note", "prescription", "medical-history", "lab-result", "scan-report", "allergy", "medication", "treatment", "surgery", "discharge-summary", "document", "other"];
const patientEntryTypes = ["medical-history", "allergy", "medication", "treatment", "surgery", "lab-result", "scan-report", "discharge-summary"];
const activeAppointmentStatuses = ["pending", "confirmed", "checked-in", "in-consultation", "completed"];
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

function configureCloudinary() {
  if (!process.env.CLOUDINARY_CLOUD_NAME || !process.env.CLOUDINARY_API_KEY || !process.env.CLOUDINARY_API_SECRET) {
    throw new AppError(503, "Secure document storage is not configured.");
  }
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
  });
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

function isValidMedicalFile(file) {
  const signatures = {
    "application/pdf": Buffer.from("%PDF-"),
    "image/jpeg": Buffer.from([0xff, 0xd8, 0xff]),
    "image/png": Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  };
  const signature = signatures[file.mimetype];
  return signature && file.buffer.subarray(0, signature.length).equals(signature);
}

function safeFileName(value) {
  return value.replace(/[\\/\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 160) || "Medical document";
}

async function logRecordAccess(request, action, { patient, record, resultCount, reasonCode } = {}) {
  return MedicalAccessLog.create({
    actor: request.user._id,
    actorRole: request.user.role,
    ...(patient ? { patient } : {}),
    ...(record ? { record } : {}),
    action,
    ...(resultCount !== undefined ? { resultCount } : {}),
    ...(reasonCode ? { reasonCode } : {}),
  });
}

function isObjectId(value) {
  return /^[a-f\d]{24}$/i.test(String(value || ""));
}

function recordSummary(record, role, userId) {
  const doctor = record.doctor && record.doctor.name
    ? { id: record.doctor._id, name: record.doctor.name, speciality: record.doctor.speciality }
    : record.doctor;
  return {
    id: record._id,
    patient: record.patient?._id || record.patient,
    doctor,
    appointment: record.appointment,
    recordType: record.recordType,
    category: record.category || record.recordType,
    title: record.title,
    content: decrypt(record.content),
    recordDate: record.recordDate || record.createdAt,
    createdAt: record.createdAt,
    ...(role === "patient" ? {
      sharedWith: (record.sharedWith || []).map((doctorId) => String(doctorId._id || doctorId)),
      createdByPatient: String(record.createdBy) === String(userId),
    } : {}),
    ...(record.file ? { file: { name: record.file.originalName, bytes: record.file.bytes, format: record.file.format } } : {}),
  };
}

function receiveMedicalUpload(request, response, next) {
  upload.single("file")(request, response, (error) => {
    if (!error) return next();
    const reasonCode = error.code === "LIMIT_FILE_SIZE" ? "file_too_large" : error instanceof AppError ? "unsupported_file_type" : "multipart_upload_failed";
    logRecordAccess(request, "upload-failed", { patient: request.patient?._id, reasonCode })
      .then(() => next(error))
      .catch(next);
  });
}

router.use(requireAuth);

router.get("/", asyncHandler(async (request, response) => {
  let filter;
  let patientId;
  if (request.user.role === "patient") {
    const patient = request.patient || await Patient.findOne({ user: request.user._id });
    if (!patient) throw new AppError(404, "Patient profile was not found.");
    patientId = patient._id;
    filter = { patient: patient._id };
  } else if (request.user.role === "doctor") {
    const doctor = await Doctor.findOne({ user: request.user._id });
    if (!doctor) throw new AppError(404, "Doctor profile was not found.");
    if (doctor.approvalStatus && doctor.approvalStatus !== "approved") throw new AppError(403, "Your doctor registration must be approved before viewing medical records.");
    if (request.query.patientId) {
      if (!isObjectId(request.query.patientId)) throw new AppError(400, "A valid patient ID is required.");
      patientId = request.query.patientId;
      const assigned = await Appointment.exists({ doctor: doctor._id, patient: patientId, status: { $in: activeAppointmentStatuses } });
      if (!assigned) throw new AppError(403, "You do not have an active care relationship with this patient.");
      filter = { patient: patientId, $or: [{ doctor: doctor._id }, { sharedWith: doctor._id }] };
    } else {
      filter = { doctor: doctor._id };
    }
  } else {
    throw new AppError(403, "Medical record contents are not available to this account.");
  }
  let query = MedicalRecord.find(filter).select("+content").sort({ recordDate: -1, createdAt: -1 }).limit(100);
  if (typeof query.populate === "function") query = query.populate("doctor", "name speciality");
  const records = await query;
  await logRecordAccess(request, "listed", { patient: patientId, resultCount: records.length });
  return response.json({ records: records.map((record) => recordSummary(record, request.user.role, request.user._id)) });
}));

router.get("/share-options", authorize("patient"), asyncHandler(async (request, response) => {
  if (!request.patient) throw new AppError(404, "Patient profile was not found.");
  const appointments = await Appointment.find({ patient: request.patient._id, status: { $in: activeAppointmentStatuses } })
    .select("doctor")
    .populate("doctor", "name speciality approvalStatus isActive")
    .sort({ date: -1 })
    .limit(100);
  const doctors = new Map();
  for (const appointment of appointments) {
    const doctor = appointment.doctor;
    if (!doctor || doctor.isActive === false || (doctor.approvalStatus && doctor.approvalStatus !== "approved")) continue;
    doctors.set(String(doctor._id), { id: String(doctor._id), name: doctor.name, speciality: doctor.speciality });
  }
  return response.json({ doctors: [...doctors.values()] });
}));

const createRecordSchema = z.object({
  appointmentId: z.string().regex(/^[a-f\d]{24}$/i).optional(),
  recordType: z.enum(["note", "prescription", ...patientEntryTypes]),
  title: z.string().trim().min(2).max(160),
  content: z.string().trim().min(1).max(10000),
  category: z.enum(fileCategories).optional(),
  recordDate: z.coerce.date().optional(),
});

router.post("/", authorize("patient", "doctor", "staff_admin", "admin", "super_admin", "hospital_admin"), validate(createRecordSchema), asyncHandler(async (request, response) => {
  const { appointmentId, recordType, title, content, category, recordDate } = request.body;
  if (request.user.role === "patient") {
    if (!request.patient) throw new AppError(404, "Patient profile was not found.");
    if (appointmentId || !patientEntryTypes.includes(recordType)) throw new AppError(403, "Patients can add only their own personal health-history entries.");
    const record = await MedicalRecord.create({
      patient: request.patient._id,
      recordType,
      category: category || recordType,
      title,
      content: encrypt(content),
      ...(recordDate ? { recordDate } : {}),
      createdBy: request.user._id,
    });
    await logRecordAccess(request, "uploaded", { patient: request.patient._id, record: record._id });
    return response.status(201).json({ record: { id: record._id, recordType: record.recordType, category: record.category, title: record.title, recordDate: record.recordDate, createdAt: record.createdAt } });
  }
  if (!appointmentId) throw new AppError(400, "Select a completed appointment for this clinical record.");
  const appointment = await Appointment.findOne({ _id: appointmentId, status: "completed" });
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
    recordType,
    category: category || recordType,
    title,
    content: encrypt(content),
    ...(recordDate ? { recordDate } : {}),
    createdBy: request.user._id,
  });
  await logRecordAccess(request, "uploaded", { patient: appointment.patient, record: record._id });
  return response.status(201).json({ record: { id: record._id, recordType: record.recordType, category: record.category, title: record.title, recordDate: record.recordDate, createdAt: record.createdAt } });
}));

router.patch("/:id/share", authorize("patient"), validate(z.object({
  doctorId: z.string().regex(/^[a-f\d]{24}$/i),
  consent: z.boolean(),
})), asyncHandler(async (request, response) => {
  if (!isObjectId(request.params.id)) throw new AppError(404, "Medical document was not found.");
  if (!request.patient) throw new AppError(404, "Patient profile was not found.");
  const record = await MedicalRecord.findOne({ _id: request.params.id, patient: request.patient._id });
  if (!record) throw new AppError(404, "Medical record was not found.");
  const doctorId = request.body.doctorId;
  if (request.body.consent) {
    const [doctor, appointment] = await Promise.all([
      Doctor.findOne({ _id: doctorId, isActive: true, $or: [{ approvalStatus: "approved" }, { approvalStatus: { $exists: false } }] }).select("_id"),
      Appointment.exists({ patient: request.patient._id, doctor: doctorId, status: { $in: activeAppointmentStatuses } }),
    ]);
    if (!doctor || !appointment) throw new AppError(403, "You can share records only with an active doctor assigned to your care.");
    await MedicalRecord.updateOne({ _id: record._id, patient: request.patient._id }, { $addToSet: { sharedWith: doctor._id } });
  } else {
    await MedicalRecord.updateOne({ _id: record._id, patient: request.patient._id }, { $pull: { sharedWith: doctorId } });
  }
  await logRecordAccess(request, request.body.consent ? "shared" : "share-revoked", { patient: request.patient._id, record: record._id });
  return response.json({ shared: request.body.consent, doctorId });
}));

async function findDocumentForUser(request) {
  if (!isObjectId(request.params.id)) throw new AppError(404, "Medical document was not found.");
  let filter;
  let doctor;
  if (request.user.role === "patient") {
    if (!request.patient) throw new AppError(404, "Patient profile was not found.");
    filter = { patient: request.patient._id };
  } else if (request.user.role === "doctor") {
    doctor = await Doctor.findOne({ user: request.user._id });
    if (!doctor || (doctor.approvalStatus && doctor.approvalStatus !== "approved")) throw new AppError(403, "An approved doctor account is required to view patient files.");
  } else {
    throw new AppError(403, "This account cannot view private medical documents.");
  }
  const query = doctor
    ? { _id: request.params.id, patient: request.query.patientId, recordType: "document", sharedWith: doctor._id }
    : { _id: request.params.id, patient: filter.patient, recordType: "document" };
  if (doctor) {
    if (!isObjectId(request.query.patientId)) throw new AppError(404, "Medical document was not found.");
    const assigned = await Appointment.exists({ doctor: doctor._id, patient: request.query.patientId, status: { $in: activeAppointmentStatuses } });
    if (!assigned) throw new AppError(403, "You do not have an active care relationship with this patient.");
  }
  const record = await MedicalRecord.findOne(query);
  if (!record?.file) throw new AppError(404, "Medical document was not found.");
  return record;
}

async function createFileAccessUrl(request, response, attachment) {
  const record = await findDocumentForUser(request);
  configureCloudinary();
  const isPreviewable = ["pdf", "jpg", "jpeg", "png"].includes(String(record.file.format).toLowerCase());
  if (!attachment && !isPreviewable) throw new AppError(415, "This file type cannot be previewed.");
  const url = cloudinary.utils.private_download_url(record.file.publicId, record.file.format, {
    resource_type: record.file.resourceType,
    expires_at: Math.floor(Date.now() / 1000) + 300,
    attachment,
  });
  await logRecordAccess(request, attachment ? "downloaded" : "previewed", {
    patient: record.patient,
    record: record._id,
  });
  return response.json({ [attachment ? "downloadUrl" : "previewUrl"]: url });
}

router.get("/:id/download", asyncHandler(async (request, response) => createFileAccessUrl(request, response, true)));
router.get("/:id/preview", asyncHandler(async (request, response) => createFileAccessUrl(request, response, false)));

router.delete("/:id", authorize("patient"), asyncHandler(async (request, response) => {
  if (!isObjectId(request.params.id)) throw new AppError(404, "Medical document was not found.");
  if (!request.patient) throw new AppError(404, "Patient profile was not found.");
  const record = await MedicalRecord.findOne({
    _id: request.params.id,
    patient: request.patient._id,
    createdBy: request.user._id,
    recordType: "document",
  });
  if (!record?.file) throw new AppError(404, "Medical document was not found.");
  configureCloudinary();
  await logRecordAccess(request, "deleted", { patient: request.patient._id, record: record._id });
  const result = await cloudinary.uploader.destroy(record.file.publicId, {
    resource_type: record.file.resourceType,
    type: "authenticated",
  });
  if (!result || !["ok", "not found"].includes(result.result)) throw new AppError(502, "The private file could not be deleted from secure storage.");
  const deletion = await MedicalRecord.deleteOne({ _id: record._id, patient: request.patient._id, createdBy: request.user._id });
  if (!deletion.deletedCount) throw new AppError(404, "Medical document was not found.");
  return response.status(204).end();
}));

router.post("/upload", authorize("patient", "doctor"), receiveMedicalUpload, asyncHandler(async (request, response) => {
  if (!request.file) throw new AppError(400, "A PDF, JPEG, or PNG file is required.");
  if (!isValidMedicalFile(request.file)) {
    await logRecordAccess(request, "upload-failed", { patient: request.patient?._id, reasonCode: "invalid_file_signature" });
    throw new AppError(400, "The file content does not match a supported PDF, JPEG, or PNG format.");
  }
  let patientId;
  let doctorId;
  let appointmentId;
  if (request.user.role === "patient") {
    if (!request.patient) throw new AppError(404, "Patient profile was not found.");
    patientId = request.patient._id;
  } else {
    const metadata = z.object({
      appointmentId: z.string().regex(/^[a-f\d]{24}$/i),
      title: z.string().trim().min(2).max(160).optional(),
      category: z.enum(fileCategories).default("document"),
      description: z.string().trim().max(10000).optional(),
      recordDate: z.coerce.date().optional(),
    }).safeParse(request.body);
    if (!metadata.success) throw new AppError(400, metadata.error.issues.map((issue) => issue.message).join(", "));
    request.body = metadata.data;
    appointmentId = metadata.data.appointmentId;
    const doctor = await Doctor.findOne({ user: request.user._id });
    if (!doctor || (doctor.approvalStatus && doctor.approvalStatus !== "approved")) throw new AppError(403, "An approved doctor account is required to upload patient documents.");
    const appointment = await Appointment.findOne({
      _id: appointmentId,
      doctor: doctor._id,
      status: { $in: activeAppointmentStatuses },
    });
    if (!appointment) throw new AppError(403, "You can upload documents only for your assigned patients.");
    patientId = appointment.patient;
    doctorId = doctor._id;
  }
  if (request.user.role === "patient") {
    const metadata = z.object({
      title: z.string().trim().min(2).max(160).optional(),
      category: z.enum(fileCategories).default("document"),
      description: z.string().trim().max(10000).optional(),
      recordDate: z.coerce.date().optional(),
    }).safeParse(request.body);
    if (!metadata.success) throw new AppError(400, metadata.error.issues.map((issue) => issue.message).join(", "));
    request.body = metadata.data;
  }
  try {
    configureCloudinary();
  } catch (error) {
    await logRecordAccess(request, "upload-failed", { patient: patientId, reasonCode: "storage_not_configured" });
    throw error;
  }
  let uploaded;
  try {
    uploaded = await new Promise((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream({
        folder: "medibook/medical-records",
        resource_type: "auto",
        access_mode: "authenticated",
      }, (error, result) => error ? reject(error) : resolve(result));
      stream.end(request.file.buffer);
    });
  } catch (error) {
    await logRecordAccess(request, "upload-failed", { patient: patientId, reasonCode: "storage_provider_failed" });
    throw new AppError(502, "The private file could not be uploaded. Please try again.");
  }
  if (!uploaded?.public_id || !uploaded.resource_type || !uploaded.format || !Number.isFinite(uploaded.bytes)) {
    await logRecordAccess(request, "upload-failed", { patient: patientId, reasonCode: "invalid_storage_response" });
    throw new AppError(502, "The private file could not be uploaded. Please try again.");
  }
  const title = safeFileName(request.body.title || request.file.originalname);
  let record;
  try {
    record = await MedicalRecord.create({
      patient: patientId,
      ...(doctorId ? { doctor: doctorId, appointment: appointmentId } : {}),
      recordType: "document",
      category: request.body.category,
      title,
      content: encrypt(request.body.description || "Private document uploaded by the patient."),
      ...(request.body.recordDate ? { recordDate: request.body.recordDate } : {}),
      file: {
        publicId: uploaded.public_id,
        resourceType: uploaded.resource_type,
        format: uploaded.format,
        bytes: uploaded.bytes,
        originalName: safeFileName(request.file.originalname),
      },
      createdBy: request.user._id,
    });
  } catch (error) {
    try {
      const cleanup = await cloudinary.uploader.destroy(uploaded.public_id, { resource_type: uploaded.resource_type, type: "authenticated" });
      if (cleanup?.result && cleanup.result !== "ok" && cleanup.result !== "not found") {
        console.error("Medical file cleanup after record-save failure was unsuccessful.");
      }
    } catch (cleanupError) {
      console.error("Medical file cleanup after record-save failure was unsuccessful:", cleanupError.message);
    }
    await logRecordAccess(request, "upload-failed", { patient: patientId, reasonCode: "record_persistence_failed" });
    throw error;
  }
  await logRecordAccess(request, "uploaded", { patient: patientId, record: record._id });
  return response.status(201).json({
    record: {
      id: record._id,
      recordType: record.recordType,
      category: record.category,
      title: record.title,
      recordDate: record.recordDate,
      createdAt: record.createdAt,
      sharedWith: [],
      file: { name: record.file.originalName, bytes: record.file.bytes, format: record.file.format },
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

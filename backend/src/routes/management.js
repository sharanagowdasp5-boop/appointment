import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { Appointment, AuditLog, Department, Doctor, DoctorAvailability, EmergencyRequest, Hospital, MedicalAccessLog, MedicalRecord, NewsletterSubscription, Notification, Patient, Payment, Specialization, User } from "../models.js";
import { AppError, asyncHandler, authorize, objectId, requireAuth, validate } from "../middleware.js";
import { doctorsRouter, hospitalsRouter } from "./doctors.js";
import { hospitalClock, isPastSlot } from "../time.js";
import { receiveDoctorImage, uploadDoctorImage } from "../doctor-images.js";
import { bedInventoryInputSchema, buildBedAvailabilitySnapshot } from "../bed-availability.js";
import { csvCell } from "../csv.js";
import { publishAppointmentUpdate } from "../appointment-events.js";
import { appointmentTransitions, rescheduleHistory, transitionUpdate } from "../appointment-workflow.js";
import { cancelUnpaidAppointmentPayments, publishPaymentUpdate } from "../payment-events.js";
import { allocateQueueToken, claimQueueForConsultation, findNextCallableAppointment, getQueueSnapshot, publishClinicQueueUpdate, releaseQueueConsultation } from "../clinic-queue.js";

const parseId = (value) => {
  const parsed = objectId.safeParse(value);
  if (!parsed.success) throw new AppError(400, "A valid ID is required.");
  return parsed.data;
};
const timeZoneSchema = z.string().max(80).refine((value) => {
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}, "Enter a valid IANA time zone.");
const socialUrlSchema = z.string().max(300).url().refine((value) => value.startsWith("https://"), "Social links must use HTTPS.").or(z.literal(""));
const socialLinksSchema = z.object({
  facebook: socialUrlSchema.optional(),
  instagram: socialUrlSchema.optional(),
  linkedin: socialUrlSchema.optional(),
}).strict();
const hospitalAddressSchema = z.object({
  line1: z.string().max(120).optional(),
  line2: z.string().max(120).optional(),
  city: z.string().max(80).optional(),
  region: z.string().max(80).optional(),
  postalCode: z.string().max(20).optional(),
  country: z.string().max(80).optional(),
}).strict();
const hospitalLocationSchema = z.object({
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
}).strict().refine(
  (value) => (value.latitude === undefined) === (value.longitude === undefined),
  "Enter both latitude and longitude.",
);
const patientAddressSchema = hospitalAddressSchema;
const patientDetailsSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().email().max(254).transform((value) => value.toLowerCase().trim()),
  phone: z.string().trim().min(7).max(30),
  dateOfBirth: z.coerce.date().optional(),
  gender: z.enum(["female", "male", "other", "prefer-not-to-say"]).optional(),
  address: patientAddressSchema.optional(),
});
const appointmentStatuses = ["pending", "confirmed", "checked-in", "in-consultation", "completed", "rejected", "cancelled", "no-show"];
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const patientPopulate = { path: "user", select: "name email phone isActive createdAt" };
const appointmentPopulate = [
  { path: "doctor", select: "name speciality image fees" },
  { path: "patient", select: "user phone age gender dateOfBirth address", populate: patientPopulate },
  { path: "hospital", select: "name" },
];

async function writeAuditLog(request, action, resourceType, resourceId, metadata = {}) {
  await AuditLog.create({
    actor: request.user._id,
    action,
    resourceType,
    resourceId,
    metadata,
  });
}

async function buildAdminAppointmentFilter(query) {
  const filter = {};
  if (query.status && !appointmentStatuses.includes(query.status)) throw new AppError(400, "Choose a valid appointment status.");
  if (query.status) filter.status = query.status;
  if (query.from || query.to) {
    const dateFilter = {};
    if (query.from) {
      const from = new Date(`${query.from}T00:00:00.000Z`);
      if (Number.isNaN(from.valueOf()) || from.toISOString().slice(0, 10) !== query.from) throw new AppError(400, "Enter a valid start date.");
      dateFilter.$gte = from;
    }
    if (query.to) {
      const to = new Date(`${query.to}T00:00:00.000Z`);
      if (Number.isNaN(to.valueOf()) || to.toISOString().slice(0, 10) !== query.to) throw new AppError(400, "Enter a valid end date.");
      to.setUTCDate(to.getUTCDate() + 1);
      dateFilter.$lt = to;
    }
    if (dateFilter.$gte && dateFilter.$lt && dateFilter.$gte >= dateFilter.$lt) throw new AppError(400, "The end date must be on or after the start date.");
    filter.date = dateFilter;
  }
  const search = String(query.search || "").trim().slice(0, 100);
  if (search) {
    const expression = new RegExp(escapeRegex(search), "i");
    const [users, patients, doctors, hospitals] = await Promise.all([
      User.find({ role: "patient", $or: [{ name: expression }, { email: expression }, { phone: expression }] }).select("_id"),
      Patient.find({ phone: expression }).select("_id"),
      Doctor.find({ name: expression }).select("_id"),
      Hospital.find({ name: expression }).select("_id"),
    ]);
    filter.$or = [
      ...( /^[a-f\d]{24}$/i.test(search) ? [{ _id: search }] : []),
      { patient: { $in: [...users.map((item) => item._id), ...patients.map((item) => item._id)] } },
      { doctor: { $in: doctors.map((item) => item._id) } },
      { hospital: { $in: hospitals.map((item) => item._id) } },
    ];
  }
  return filter;
}

async function notifyAppointment(appointment, title, message, request, action, previousDate) {
  await publishAppointmentUpdate(appointment, {
    io: request.app.locals.io,
    title,
    message,
    action,
    previousDate,
  });
}

async function releaseAppointmentSlot(appointment) {
  await DoctorAvailability.updateOne(
    { doctor: appointment.doctor, date: appointment.date, slots: { $elemMatch: { startAt: appointment.slot, appointment: appointment._id } } },
    { $set: { "slots.$.isBooked": false, "slots.$.appointment": null } },
  );
}

export const departmentRouter = Router();
departmentRouter.get("/", asyncHandler(async (_request, response) => {
  const departments = await Department.find({ isActive: true }).sort({ name: 1 }).populate("hospital", "name");
  return response.json({ departments });
}));

export const specializationRouter = Router();
specializationRouter.get("/", asyncHandler(async (_request, response) => response.json({
  specializations: await Specialization.find({ isActive: true }).sort({ name: 1 }),
})));

export const adminRouter = Router();
adminRouter.use(requireAuth, authorize("staff_admin", "admin", "super_admin", "hospital_admin", "receptionist"));

adminRouter.get("/queues/live", asyncHandler(async (request, response) => {
  const dateValue = request.query.date === undefined
    ? hospitalClock("Asia/Kolkata").date
    : String(request.query.date);
  const date = new Date(`${dateValue}T00:00:00.000Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateValue) || Number.isNaN(date.valueOf()) || date.toISOString().slice(0, 10) !== dateValue) {
    throw new AppError(400, "Enter a valid queue date.");
  }
  const activeDoctorIds = await Appointment.distinct("doctor", {
    date,
    status: { $in: ["confirmed", "checked-in", "in-consultation"] },
  });
  const doctors = activeDoctorIds.length ? await Doctor.find({
    _id: { $in: activeDoctorIds },
    isActive: true,
    approvalStatus: { $ne: "rejected" },
  })
    .select("name speciality hospital averageConsultationMinutes")
    .populate("hospital", "name") : [];
  const queues = await Promise.all(doctors.map(async (doctor) => ({
    doctor: {
      id: doctor._id,
      name: doctor.name,
      speciality: doctor.speciality,
      hospital: doctor.hospital?.name || "Hospital",
    },
    queue: await getQueueSnapshot(doctor._id, date, doctor.averageConsultationMinutes || 15),
  })));
  return response.json({
    date: dateValue,
    queues: queues
      .filter(({ queue }) => queue.scheduledCount > 0)
      .map(({ doctor, queue }) => ({
        doctor,
        queue: {
          ...queue,
          appointments: queue.appointments.map(({ patientUserId, ...appointment }) => appointment),
        },
      })),
  });
}));

adminRouter.get("/payments", asyncHandler(async (request, response) => {
  const page = Math.max(Number(request.query.page) || 1, 1);
  const pageSize = Math.min(Math.max(Number(request.query.pageSize) || 25, 1), 100);
  const filter = {};
  if (request.query.status) {
    if (!["created", "processing", "pending", "paid", "failed", "refund-pending", "refunded", "cancelled"].includes(request.query.status)) {
      throw new AppError(400, "Choose a valid payment status.");
    }
    filter.status = request.query.status;
  }
  if (request.query.method) {
    if (!["razorpay", "cash-at-hospital"].includes(request.query.method)) throw new AppError(400, "Choose a valid payment method.");
    filter.paymentMethod = request.query.method;
  }
  const [records, total, summary] = await Promise.all([
    Payment.find(filter).sort({ createdAt: -1 }).skip((page - 1) * pageSize).limit(pageSize)
      .populate({ path: "patient", select: "user", populate: { path: "user", select: "name email" } })
      .populate({ path: "appointment", select: "date slot status doctor", populate: { path: "doctor", select: "name speciality" } }),
    Payment.countDocuments(filter),
    Payment.aggregate([
      { $group: {
        _id: null,
        paidOnline: { $sum: { $cond: [{ $and: [{ $eq: ["$status", "paid"] }, { $eq: ["$paymentMethod", "razorpay"] }] }, "$amount", 0] } },
        cashCollected: { $sum: { $cond: [{ $and: [{ $eq: ["$status", "paid"] }, { $eq: ["$paymentMethod", "cash-at-hospital"] }] }, "$amount", 0] } },
        pendingCash: { $sum: { $cond: [{ $and: [{ $eq: ["$status", "pending"] }, { $eq: ["$paymentMethod", "cash-at-hospital"] }] }, 1, 0] } },
        failed: { $sum: { $cond: [{ $eq: ["$status", "failed"] }, 1, 0] } },
        refundPending: { $sum: { $cond: [{ $eq: ["$status", "refund-pending"] }, 1, 0] } },
      } },
    ]),
  ]);
  return response.json({
    payments: records.map((payment) => ({
      id: payment._id,
      amount: payment.amount,
      currency: payment.currency,
      paymentMethod: payment.paymentMethod,
      status: payment.status,
      createdAt: payment.createdAt,
      receiptNumber: payment.receiptNumber,
      patient: { name: payment.patient?.user?.name || "Patient", email: payment.patient?.user?.email || "" },
      appointment: payment.appointment ? {
        id: payment.appointment._id,
        date: payment.appointment.date,
        slot: payment.appointment.slot,
        status: payment.appointment.status,
        doctor: payment.appointment.doctor?.name || "Doctor",
        speciality: payment.appointment.doctor?.speciality || "",
      } : null,
    })),
    summary: summary[0] || { paidOnline: 0, cashCollected: 0, pendingCash: 0, failed: 0, refundPending: 0 },
    page,
    pageSize,
    total,
    totalPages: Math.ceil(total / pageSize),
  });
}));

adminRouter.patch("/payments/:id/cash-collected", authorize("receptionist", "staff_admin", "admin", "super_admin", "hospital_admin"), asyncHandler(async (request, response) => {
  const id = parseId(request.params.id);
  const payment = await Payment.findOne({ _id: id, paymentMethod: "cash-at-hospital", status: "pending" });
  if (!payment) throw new AppError(404, "A pending Cash at Hospital payment was not found.");
  const appointment = await Appointment.findById(payment.appointment).select("status");
  if (!appointment || !["confirmed", "checked-in", "in-consultation", "completed"].includes(appointment.status)) {
    throw new AppError(409, "Cash can be collected only after the appointment has been confirmed.");
  }
  const now = new Date();
  const receiptNumber = `MB-${now.getTime()}-${payment._id.toString().slice(-6).toUpperCase()}`;
  const collected = await Payment.findOneAndUpdate(
    { _id: id, paymentMethod: "cash-at-hospital", status: "pending" },
    {
      $set: { status: "paid", collectedBy: request.user._id, collectedAt: now, verifiedAt: now, receiptNumber },
      $unset: { activePaymentKey: 1 },
      $push: { statusHistory: { status: "paid", changedBy: request.user._id, reason: "Cash collected at hospital reception." } },
    },
    { new: true, runValidators: true },
  );
  if (!collected) throw new AppError(409, "This cash payment was already collected or changed.");
  const updatedAppointment = await Appointment.findByIdAndUpdate(
    collected.appointment,
    { $set: { paymentStatus: "paid" } },
    { new: true },
  );
  if (!updatedAppointment) {
    await Payment.findOneAndUpdate(
      { _id: id, status: "paid", collectedBy: request.user._id },
      {
        $set: { status: "pending", activePaymentKey: collected.appointment.toString() },
        $unset: { collectedBy: 1, collectedAt: 1, verifiedAt: 1, receiptNumber: 1 },
        $push: { statusHistory: { status: "pending", changedBy: request.user._id, reason: "Appointment record was not found; collection update rolled back." } },
      },
    );
    throw new AppError(404, "The appointment was not found; cash collection was not recorded.");
  }
  await writeAuditLog(request, "payment.cash_collected", "Payment", id, { amount: collected.amount, receiptNumber });
  const patient = await Patient.findById(collected.patient).select("user");
  if (patient?.user) {
    await publishPaymentUpdate({
      io: request.app.locals.io,
      userId: patient.user,
      payment: collected,
      title: "Cash payment received",
      message: `Your Cash at Hospital payment of ${collected.currency} ${collected.amount} has been recorded.`,
    });
  }
  return response.json({ payment: { id: collected._id, status: collected.status, receiptNumber: collected.receiptNumber } });
}));

adminRouter.get("/medical-records/overview", authorize("staff_admin", "admin", "super_admin", "hospital_admin"), asyncHandler(async (_request, response) => {
  const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const [storageRows, uploadFailuresLast7Days, accessLogs] = await Promise.all([
    MedicalRecord.aggregate([{
      $group: {
        _id: null,
        totalRecords: { $sum: 1 },
        privateFiles: { $sum: { $cond: [{ $ifNull: ["$file", false] }, 1, 0] } },
        storedBytes: { $sum: { $ifNull: ["$file.bytes", 0] } },
      },
    }]),
    MedicalAccessLog.countDocuments({ action: "upload-failed", createdAt: { $gte: since } }),
    MedicalAccessLog.find()
      .select("actor actorRole patient record action resultCount reasonCode createdAt")
      .sort({ createdAt: -1 })
      .limit(30)
      .populate("actor", "name role"),
  ]);
  const storage = storageRows[0] || { totalRecords: 0, privateFiles: 0, storedBytes: 0 };
  return response.json({
    storage: {
      totalRecords: storage.totalRecords,
      privateFiles: storage.privateFiles,
      storedBytes: storage.storedBytes,
    },
    uploadFailuresLast7Days,
    retentionPolicy: {
      mode: "manual",
      automaticDeletion: false,
      description: "Files are not automatically deleted. Patients can delete files they uploaded.",
    },
    accessLogs: accessLogs.map((entry) => ({
      id: entry._id,
      actorName: entry.actor?.name || "Account",
      actorRole: entry.actorRole,
      patientId: entry.patient ? String(entry.patient) : null,
      recordId: entry.record ? String(entry.record) : null,
      action: entry.action,
      resultCount: entry.resultCount,
      reasonCode: entry.reasonCode,
      createdAt: entry.createdAt,
    })),
  });
}));

adminRouter.get("/hospitals", asyncHandler(async (_request, response) => response.json({
  hospitals: await Hospital.find().sort({ name: 1 }),
})));

adminRouter.get("/bed-availability", asyncHandler(async (_request, response) => {
  const hospitals = await Hospital.find({ isActive: true }).select("name bedInventory").sort({ name: 1 }).lean();
  return response.json(buildBedAvailabilitySnapshot(hospitals));
}));

adminRouter.get("/specializations", asyncHandler(async (_request, response) => response.json({
  specializations: await Specialization.find().sort({ name: 1 }),
})));

adminRouter.post("/specializations", validate(z.object({
  name: z.string().trim().min(2).max(100),
  description: z.string().max(1000).optional(),
})), asyncHandler(async (request, response) => response.status(201).json({
  specialization: await Specialization.create(request.body),
})));

adminRouter.patch("/specializations/:id", validate(z.object({
  name: z.string().trim().min(2).max(100).optional(),
  description: z.string().max(1000).optional(),
  isActive: z.boolean().optional(),
})), asyncHandler(async (request, response) => {
  const specialization = await Specialization.findByIdAndUpdate(parseId(request.params.id), { $set: request.body }, { new: true, runValidators: true });
  if (!specialization) throw new AppError(404, "Specialization was not found.");
  return response.json({ specialization });
}));

adminRouter.post("/hospitals", validate(z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().max(1000).optional(),
  phone: z.string().max(30).optional(),
  emergencyPhone: z.string().max(30).optional(),
  hasEmergencyDepartment: z.boolean().optional(),
  email: z.string().email().max(254).or(z.literal("")).optional(),
  workingHours: z.string().max(200).optional(),
  socialLinks: socialLinksSchema.optional(),
  contactDetailsVerified: z.boolean().optional(),
  timeZone: timeZoneSchema.optional(),
  address: hospitalAddressSchema.optional(),
  location: hospitalLocationSchema.optional(),
})), asyncHandler(async (request, response) => {
  const { contactDetailsVerified, ...details } = request.body;
  const hasPublicContact = Boolean(details.phone || details.email || details.address?.line1 || details.address?.city);
  if (contactDetailsVerified && !hasPublicContact) throw new AppError(400, "Add a real phone, email, or address before publishing hospital contact details.");
  return response.status(201).json({ hospital: await Hospital.create({ ...details, contactDetailsVerified: Boolean(contactDetailsVerified) }) });
}));

adminRouter.patch("/hospitals/:id", validate(z.object({
  name: z.string().trim().min(2).max(120).optional(),
  description: z.string().max(1000).optional(),
  phone: z.string().max(30).optional(),
  emergencyPhone: z.string().max(30).optional(),
  hasEmergencyDepartment: z.boolean().optional(),
  email: z.string().email().max(254).or(z.literal("")).optional(),
  workingHours: z.string().max(200).optional(),
  socialLinks: socialLinksSchema.optional(),
  contactDetailsVerified: z.boolean().optional(),
  timeZone: timeZoneSchema.optional(),
  isActive: z.boolean().optional(),
  address: hospitalAddressSchema.optional(),
  location: hospitalLocationSchema.optional(),
})), asyncHandler(async (request, response) => {
  const id = parseId(request.params.id);
  const existing = await Hospital.findById(id);
  if (!existing) throw new AppError(404, "Hospital was not found.");
  if (request.body.contactDetailsVerified === true) {
    const currentAddress = existing.address?.toObject ? existing.address.toObject() : existing.address || {};
    const address = { ...currentAddress, ...request.body.address };
    const hasPublicContact = Boolean(request.body.phone ?? existing.phone)
      || Boolean(request.body.email ?? existing.email)
      || Boolean(address.line1 || address.city);
    if (!hasPublicContact) throw new AppError(400, "Add a real phone, email, or address before publishing hospital contact details.");
  }
  const hospital = await Hospital.findByIdAndUpdate(id, { $set: request.body }, { new: true, runValidators: true });
  return response.json({ hospital });
}));

adminRouter.patch("/hospitals/:id/beds", validate(bedInventoryInputSchema), asyncHandler(async (request, response) => {
  const id = parseId(request.params.id);
  const hospital = await Hospital.findById(id);
  if (!hospital) throw new AppError(404, "Hospital was not found.");

  hospital.bedInventory = {
    ...request.body,
    updatedAt: new Date(),
    updatedBy: request.user._id,
  };
  await hospital.save();
  await writeAuditLog(request, "hospital.bed_inventory.updated", "Hospital", hospital._id, {
    totalBeds: request.body.totalBeds,
    occupiedBeds: request.body.occupiedBeds,
    icuTotalBeds: request.body.icuTotalBeds,
    icuOccupiedBeds: request.body.icuOccupiedBeds,
    emergencyTotalBeds: request.body.emergencyTotalBeds,
    emergencyOccupiedBeds: request.body.emergencyOccupiedBeds,
  });
  return response.json({ message: "Bed inventory updated." });
}));

adminRouter.post("/departments", validate(z.object({
  name: z.string().trim().min(2).max(100),
  description: z.string().max(1000).optional(),
  hospital: z.string().regex(/^[a-f\d]{24}$/i),
})), asyncHandler(async (request, response) => {
  if (!await Hospital.exists({ _id: request.body.hospital, isActive: true })) throw new AppError(404, "An active hospital was not found.");
  return response.status(201).json({ department: await Department.create(request.body) });
}));

adminRouter.patch("/departments/:id", validate(z.object({
  name: z.string().trim().min(2).max(100).optional(),
  description: z.string().max(1000).optional(),
  isActive: z.boolean().optional(),
})), asyncHandler(async (request, response) => {
  const department = await Department.findByIdAndUpdate(parseId(request.params.id), { $set: request.body }, { new: true, runValidators: true });
  if (!department) throw new AppError(404, "Department was not found.");
  return response.json({ department });
}));

adminRouter.get("/analytics", asyncHandler(async (_request, response) => {
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const tomorrow = new Date(today);
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  const since = new Date(today);
  since.setUTCDate(since.getUTCDate() - 29);
  const activeEmergencyStatuses = ["requested", "acknowledged", "in-progress"];
  const [
    totalPatients,
    totalDoctors,
    totalAppointments,
    totalHospitals,
    todayAppointments,
    statusCounts,
    pendingDoctorApprovals,
    activeEmergencyRequests,
    ambulanceRequests,
    revenue,
    bySpeciality,
    daily,
    hospitalPerformance,
    doctorPerformance,
  ] = await Promise.all([
    Patient.countDocuments(),
    Doctor.countDocuments({ isActive: true, $or: [{ approvalStatus: "approved" }, { approvalStatus: { $exists: false } }] }),
    Appointment.countDocuments(),
    Hospital.countDocuments({ isActive: true }),
    Appointment.countDocuments({ date: { $gte: today, $lt: tomorrow } }),
    Appointment.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
    Doctor.countDocuments({ approvalStatus: "pending" }),
    EmergencyRequest.countDocuments({ status: { $in: activeEmergencyStatuses } }),
    EmergencyRequest.countDocuments({ type: "ambulance", status: { $in: activeEmergencyStatuses } }),
    Payment.aggregate([{ $match: { status: "paid" } }, { $group: { _id: null, total: { $sum: "$amount" } } }]),
    Appointment.aggregate([{ $match: { date: { $gte: since }, status: { $nin: ["cancelled", "rejected"] } } }, { $lookup: { from: "doctors", localField: "doctor", foreignField: "_id", as: "doctor" } }, { $unwind: "$doctor" }, { $group: { _id: "$doctor.speciality", appointments: { $sum: 1 } } }, { $sort: { appointments: -1 } }, { $limit: 8 }]),
    Appointment.aggregate([{ $match: { date: { $gte: since }, status: { $nin: ["cancelled", "rejected"] } } }, { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$date" } }, appointments: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
    Appointment.aggregate([{ $match: { date: { $gte: since }, status: { $nin: ["cancelled", "rejected"] }, hospital: { $exists: true } } }, { $group: { _id: "$hospital", appointments: { $sum: 1 } } }, { $sort: { appointments: -1 } }, { $limit: 5 }, { $lookup: { from: "hospitals", localField: "_id", foreignField: "_id", as: "hospital" } }, { $unwind: "$hospital" }, { $project: { _id: "$hospital._id", name: "$hospital.name", appointments: 1 } }]),
    Appointment.aggregate([{ $match: { date: { $gte: since }, status: "completed" } }, { $group: { _id: "$doctor", completedAppointments: { $sum: 1 } } }, { $sort: { completedAppointments: -1 } }, { $limit: 5 }, { $lookup: { from: "doctors", localField: "_id", foreignField: "_id", as: "doctor" } }, { $unwind: "$doctor" }, { $project: { _id: "$doctor._id", name: "$doctor.name", speciality: "$doctor.speciality", completedAppointments: 1 } }]),
  ]);
  const count = daily.reduce((total, item) => total + item.appointments, 0);
  const appointmentCounts = Object.fromEntries(statusCounts.map(({ _id, count: statusCount }) => [_id, statusCount]));
  return response.json({
    metrics: {
      totalPatients,
      totalDoctors,
      totalHospitals,
      totalAppointments,
      todayAppointments,
      pendingAppointments: appointmentCounts.pending || 0,
      confirmedAppointments: appointmentCounts.confirmed || 0,
      completedAppointments: appointmentCounts.completed || 0,
      cancelledAppointments: appointmentCounts.cancelled || 0,
      pendingDoctorApprovals,
      activeEmergencyRequests,
      ambulanceRequests,
      revenue: revenue[0]?.total || 0,
    },
    demand: {
      periodDays: 30,
      daily,
      specialties: bySpeciality,
      hospitals: hospitalPerformance,
      doctors: doctorPerformance,
      forecastNext30Days: Math.round(count / 30 * 30),
    },
  });
}));

adminRouter.get("/users", asyncHandler(async (request, response) => {
  const page = Math.max(Number(request.query.page) || 1, 1);
  const users = await User.find().select("name email role isActive createdAt").sort({ createdAt: -1 }).skip((page - 1) * 25).limit(25);
  return response.json({ users, page, pageSize: 25 });
}));

adminRouter.get("/patients/export.csv", asyncHandler(async (request, response) => {
  await writeAuditLog(request, "patients.exported", "Patient");
  response.setHeader("Content-Type", "text/csv; charset=utf-8");
  response.setHeader("Content-Disposition", 'attachment; filename="patients.csv"');
  response.write("Patient ID,Name,Email,Phone,Date of birth,Gender,Registered at,Account status\r\n");
  const cursor = Patient.find().sort({ createdAt: -1 }).populate(patientPopulate).cursor();
  for await (const patient of cursor) {
    if (request.destroyed) break;
    const user = patient.user;
    const row = [
      patient._id,
      user?.name,
      user?.email,
      patient.phone || user?.phone,
      patient.dateOfBirth?.toISOString().slice(0, 10),
      patient.gender,
      user?.createdAt?.toISOString(),
      user?.isActive ? "active" : "inactive",
    ].map(csvCell).join(",");
    if (!response.write(`${row}\r\n`)) await new Promise((resolve) => response.once("drain", resolve));
  }
  return response.end();
}));

adminRouter.get("/patients", asyncHandler(async (request, response) => {
  const page = Math.max(Number(request.query.page) || 1, 1);
  const pageSize = Math.min(Math.max(Number(request.query.pageSize) || 25, 1), 100);
  const search = String(request.query.search || "").trim().slice(0, 100);
  let filter = {};
  if (search) {
    const expression = new RegExp(escapeRegex(search), "i");
    const userFilter = { role: "patient", $or: [{ name: expression }, { email: expression }, { phone: expression }] };
    const [users, exactPatient] = await Promise.all([
      User.find(userFilter).select("_id"),
      /^[a-f\d]{24}$/i.test(search) ? Patient.findById(search).select("_id") : null,
    ]);
    filter = {
      $or: [
        { user: { $in: users.map((item) => item._id) } },
        { phone: expression },
        ...(exactPatient ? [{ _id: exactPatient._id }] : []),
      ],
    };
  }
  const [patients, total] = await Promise.all([
    Patient.find(filter).sort({ createdAt: -1 }).skip((page - 1) * pageSize).limit(pageSize).populate(patientPopulate),
    Patient.countDocuments(filter),
  ]);
  await writeAuditLog(request, "patients.listed", "Patient", undefined, { page, pageSize, resultCount: patients.length });
  return response.json({ patients, page, pageSize, total, totalPages: Math.ceil(total / pageSize) });
}));

adminRouter.post("/patients", validate(patientDetailsSchema.extend({
  password: z.string().min(12).max(128),
})), asyncHandler(async (request, response) => {
  const { name, email, phone, password, ...details } = request.body;
  const user = await User.create({ name, email, phone, role: "patient", passwordHash: await bcrypt.hash(password, 12) });
  try {
    const patient = await Patient.create({ ...details, phone, user: user._id });
    await writeAuditLog(request, "patient.created", "Patient", patient._id);
    return response.status(201).json({ patient: await Patient.findById(patient._id).populate(patientPopulate) });
  } catch (error) {
    await User.deleteOne({ _id: user._id });
    throw error;
  }
}));

adminRouter.get("/patients/:id", asyncHandler(async (request, response) => {
  const id = parseId(request.params.id);
  const patient = await Patient.findById(id).populate(patientPopulate);
  if (!patient) throw new AppError(404, "Patient was not found.");
  const [appointments, payments] = await Promise.all([
    Appointment.find({ patient: id }).sort({ date: -1 }).limit(50).populate(appointmentPopulate),
    Payment.find({ patient: id }).select("appointment amount currency status createdAt").sort({ createdAt: -1 }).limit(50),
  ]);
  await writeAuditLog(request, "patient.profile_viewed", "Patient", id);
  return response.json({ patient, appointments, payments });
}));

adminRouter.patch("/patients/:id", validate(patientDetailsSchema.partial().refine(
  (value) => Object.keys(value).length > 0,
  "Provide at least one patient field to update.",
)), asyncHandler(async (request, response) => {
  const id = parseId(request.params.id);
  const patient = await Patient.findById(id);
  if (!patient) throw new AppError(404, "Patient was not found.");
  const { name, email, phone, ...details } = request.body;
  if (name !== undefined) await User.updateOne({ _id: patient.user }, { $set: { name } });
  if (email !== undefined) await User.updateOne({ _id: patient.user }, { $set: { email } }, { runValidators: true });
  if (phone !== undefined) {
    patient.phone = phone;
    await User.updateOne({ _id: patient.user }, { $set: { phone } });
  }
  Object.assign(patient, details);
  await patient.save();
  await writeAuditLog(request, "patient.updated", "Patient", id, { fields: Object.keys(request.body) });
  return response.json({ patient: await Patient.findById(id).populate(patientPopulate) });
}));

adminRouter.get("/newsletter", asyncHandler(async (_request, response) => {
  const subscriptions = await NewsletterSubscription.find({ status: "subscribed" }).sort({ subscribedAt: -1 }).limit(500);
  return response.json({ subscriptions });
}));

adminRouter.patch("/users/:id/status", validate(z.object({ isActive: z.boolean() })), asyncHandler(async (request, response) => {
  const id = parseId(request.params.id);
  if (id.toString() === request.user._id.toString() && !request.body.isActive) throw new AppError(400, "You can’t deactivate your own administrator account.");
  const user = await User.findByIdAndUpdate(id, { isActive: request.body.isActive }, { new: true }).select("name email role isActive");
  if (!user) throw new AppError(404, "User was not found.");
  if (user.role === "doctor") {
    const doctor = await Doctor.findOne({ user: user._id });
    if (doctor) {
      doctor.isActive = request.body.isActive && (!doctor.approvalStatus || doctor.approvalStatus === "approved");
      await doctor.save();
    }
  }
  if (user.role === "patient") {
    const patient = await Patient.findOne({ user: user._id }).select("_id");
    if (patient) await writeAuditLog(request, "patient.account_status_updated", "Patient", patient._id, { isActive: user.isActive });
  }
  return response.json({ user });
}));

adminRouter.get("/appointments", asyncHandler(async (request, response) => {
  const page = Math.max(Number(request.query.page) || 1, 1);
  const pageSize = Math.min(Math.max(Number(request.query.pageSize) || 25, 1), 100);
  const filter = await buildAdminAppointmentFilter(request.query);
  const [appointments, total] = await Promise.all([
    Appointment.find(filter).sort({ date: -1, createdAt: -1 }).skip((page - 1) * pageSize).limit(pageSize).populate(appointmentPopulate),
    Appointment.countDocuments(filter),
  ]);
  return response.json({ appointments, page, pageSize, total, totalPages: Math.ceil(total / pageSize) });
}));

adminRouter.get("/appointments/export.csv", asyncHandler(async (request, response) => {
  const filter = await buildAdminAppointmentFilter(request.query);
  await writeAuditLog(request, "appointments.exported", "Appointment", undefined, {
    status: request.query.status || "",
    from: request.query.from || "",
    to: request.query.to || "",
  });
  response.setHeader("Content-Type", "text/csv; charset=utf-8");
  response.setHeader("Content-Disposition", 'attachment; filename="appointments.csv"');
  response.write("Appointment ID,Patient,Doctor,Hospital,Date,Local time,Status,Visit type,Fee (INR),Payment status\r\n");
  const cursor = Appointment.find(filter).sort({ date: -1, createdAt: -1 }).populate(appointmentPopulate).cursor({ batchSize: 100 });
  for await (const appointment of cursor) {
    if (request.destroyed) break;
    const row = [
      appointment._id,
      appointment.patient?.user?.name,
      appointment.doctor?.name,
      appointment.hospital?.name,
      appointment.date?.toISOString().slice(0, 10),
      appointment.slot,
      appointment.status,
      appointment.visitType,
      appointment.amount,
      appointment.paymentStatus,
    ].map(csvCell).join(",");
    if (!response.write(`${row}\r\n`)) await new Promise((resolve) => response.once("drain", resolve));
  }
  return response.end();
}));

adminRouter.patch("/appointments/:id/status", validate(z.object({
  status: z.enum(appointmentStatuses),
  reason: z.string().trim().min(2).max(500).optional(),
})), asyncHandler(async (request, response) => {
  const id = parseId(request.params.id);
  const appointment = await Appointment.findById(id);
  if (!appointment) throw new AppError(404, "Appointment was not found.");
  if (!appointmentTransitions[appointment.status]?.includes(request.body.status)) {
    throw new AppError(409, `An appointment cannot move from ${appointment.status} to ${request.body.status}.`);
  }
  const doctor = await Doctor.findById(appointment.doctor).populate("hospital", "timeZone");
  if (!doctor) throw new AppError(404, "The assigned doctor was not found.");
  if (request.body.status === "checked-in" && appointment.date.toISOString().slice(0, 10) !== hospitalClock(doctor.hospital?.timeZone || "Asia/Kolkata").date) {
    throw new AppError(400, "Patients can only be checked in on the appointment date.");
  }
  if (request.body.status === "in-consultation" && appointment.status === "confirmed" && appointment.visitType !== "online") {
    throw new AppError(409, "Check the patient in before starting an in-person consultation.");
  }
  if (request.body.status === "in-consultation" && !isPastSlot(appointment.date, appointment.slot, doctor.hospital?.timeZone || "Asia/Kolkata")) {
    throw new AppError(400, "A consultation can only start at or after the appointment time.");
  }
  if (request.body.status === "no-show" && !isPastSlot(appointment.date, appointment.slot, doctor.hospital?.timeZone || "Asia/Kolkata")) {
    throw new AppError(400, "A patient can only be marked as a no-show after the appointment start time.");
  }
  const previousStatus = appointment.status;
  const queueClaimed = request.body.status === "in-consultation";
  if (queueClaimed) {
    const queue = await getQueueSnapshot(appointment.doctor, appointment.date, doctor.averageConsultationMinutes || 15);
    if (queue.currentServing || findNextCallableAppointment(queue, doctor.hospital?.timeZone || "Asia/Kolkata")?.appointmentId !== appointment._id.toString()) {
      throw new AppError(409, "Call patients in queue order after their appointment time.");
    }
    await claimQueueForConsultation(appointment.doctor, appointment.date, appointment._id);
  }
  const updated = await Appointment.findOneAndUpdate(
    { _id: id, status: previousStatus },
    transitionUpdate(request.body.status, request.user._id, request.body.reason),
    { new: true, runValidators: true },
  );
  if (!updated) {
    if (queueClaimed) await releaseQueueConsultation(appointment.doctor, appointment.date, appointment._id);
    throw new AppError(409, "This appointment changed. Refresh and try again.");
  }
  if (["rejected", "cancelled", "no-show"].includes(updated.status)) {
    await releaseAppointmentSlot(updated);
    await cancelUnpaidAppointmentPayments(updated._id, request.user._id, `Appointment ${updated.status}.`);
  }
  if (updated.status === "completed") await releaseQueueConsultation(updated.doctor, updated.date, updated._id);
  await writeAuditLog(request, "appointment.status_updated", "Appointment", id, { from: previousStatus, to: updated.status, reason: request.body.reason || "" });
  await notifyAppointment(updated, "Appointment status updated", `Your appointment status is now ${updated.status}.`, request, updated.status);
  await publishClinicQueueUpdate(updated.doctor, updated.date, request.app.locals.io, doctor.averageConsultationMinutes || 15, doctor.hospital?.timeZone || "Asia/Kolkata");
  return response.json({ appointment: await Appointment.findById(id).populate(appointmentPopulate) });
}));

adminRouter.patch("/appointments/:id/reschedule", validate(z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
  }, "Enter a valid calendar date."),
  slot: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
})), asyncHandler(async (request, response) => {
  const id = parseId(request.params.id);
  const appointment = await Appointment.findById(id);
  if (!appointment || !["pending", "confirmed"].includes(appointment.status)) throw new AppError(404, "An active appointment was not found.");
  const nextDate = new Date(`${request.body.date}T00:00:00.000Z`);
  const nextSlot = request.body.slot;
  if (appointment.date.toISOString() === nextDate.toISOString() && appointment.slot === nextSlot) {
    throw new AppError(400, "Choose a different appointment time.");
  }
  const doctor = await Doctor.findById(appointment.doctor).populate("hospital", "timeZone");
  if (!doctor || !doctor.isActive) throw new AppError(404, "The assigned doctor is unavailable.");
  if (isPastSlot(appointment.date, appointment.slot, doctor.hospital?.timeZone || "Asia/Kolkata")) throw new AppError(400, "Past appointments can’t be rescheduled.");
  if (isPastSlot(request.body.date, nextSlot, doctor.hospital?.timeZone || "Asia/Kolkata")) {
    throw new AppError(400, "Choose a future appointment time.");
  }
  const reservation = await DoctorAvailability.findOneAndUpdate(
    { doctor: appointment.doctor, date: nextDate, isBlocked: { $ne: true }, slots: { $elemMatch: { startAt: nextSlot, isBooked: false } } },
    { $set: { "slots.$.isBooked": true, "slots.$.appointment": appointment._id } },
    { new: true },
  );
  if (!reservation) throw new AppError(409, "That time is no longer available. Choose another opening.");
  let nextQueueToken;
  try {
    nextQueueToken = await allocateQueueToken(appointment.doctor, nextDate);
  } catch (error) {
    await releaseAppointmentSlot({ doctor: appointment.doctor, date: nextDate, slot: nextSlot, _id: appointment._id });
    throw error;
  }
  const oldDate = appointment.date;
  const oldSlot = appointment.slot;
  const updated = await Appointment.findOneAndUpdate(
    { _id: appointment._id, status: appointment.status, date: oldDate, slot: oldSlot },
    {
      $set: {
        date: nextDate,
        slot: nextSlot,
        queueToken: nextQueueToken,
        activeSlotKey: `${appointment.doctor.toString()}:${request.body.date}:${nextSlot}`,
      },
      $unset: { queueApproachingNotifiedAt: 1 },
      $push: { statusHistory: rescheduleHistory(appointment.status, request.user._id, oldDate, oldSlot, nextDate, nextSlot) },
    },
    { new: true, runValidators: true },
  );
  if (!updated) {
    await releaseAppointmentSlot({ doctor: appointment.doctor, date: nextDate, slot: nextSlot, _id: appointment._id });
    throw new AppError(409, "This appointment changed. Refresh and try again.");
  }
  await releaseAppointmentSlot({ doctor: appointment.doctor, date: oldDate, slot: oldSlot, _id: appointment._id });
  await writeAuditLog(request, "appointment.rescheduled", "Appointment", id, {
    fromDate: oldDate.toISOString().slice(0, 10),
    fromSlot: oldSlot,
    toDate: request.body.date,
    toSlot: nextSlot,
  });
  await notifyAppointment(updated, "Appointment rescheduled", `Your appointment is now set for ${request.body.date} at ${nextSlot}.`, request, "rescheduled", oldDate);
  await publishClinicQueueUpdate(updated.doctor, oldDate, request.app.locals.io, doctor.averageConsultationMinutes || 15, doctor.hospital?.timeZone || "Asia/Kolkata");
  if (oldDate.valueOf() !== nextDate.valueOf()) {
    await publishClinicQueueUpdate(updated.doctor, nextDate, request.app.locals.io, doctor.averageConsultationMinutes || 15, doctor.hospital?.timeZone || "Asia/Kolkata");
  }
  return response.json({ appointment: await Appointment.findById(id).populate(appointmentPopulate) });
}));

adminRouter.get("/doctors", asyncHandler(async (_request, response) => response.json({ doctors: await Doctor.find().select("+phone +licenseNumber").populate("hospital", "name").populate("department", "name") })));

adminRouter.post("/doctors/:id/image", authorize("staff_admin", "admin", "super_admin", "hospital_admin"), receiveDoctorImage, asyncHandler(async (request, response) => {
  const id = parseId(request.params.id);
  const doctor = await Doctor.findById(id);
  if (!doctor) throw new AppError(404, "Doctor was not found.");
  doctor.image = await uploadDoctorImage(request.file, doctor._id.toString());
  await doctor.save();
  return response.json({ doctor });
}));

adminRouter.post("/doctors", validate(z.object({
  name: z.string().trim().min(2).max(80),
  speciality: z.string().trim().min(2).max(100),
  degree: z.string().max(120).optional(),
  experience: z.string().max(80).optional(),
  phone: z.string().trim().min(7).max(30).optional(),
  licenseNumber: z.string().trim().min(3).max(80).optional(),
  about: z.string().max(2000).optional(),
  image: z.string().url().max(500).optional(),
  fees: z.number().min(0).max(100000),
  hospital: z.string().regex(/^[a-f\d]{24}$/i),
  department: z.string().regex(/^[a-f\d]{24}$/i).optional(),
  email: z.string().email().optional(),
  password: z.string().min(12).max(128).optional(),
})), asyncHandler(async (request, response) => {
  const { email, password, ...details } = request.body;
  if (Boolean(email) !== Boolean(password)) return response.status(400).json({ message: "Provide both email and password to create a doctor sign-in." });
  if (!await Hospital.exists({ _id: details.hospital, isActive: true })) throw new AppError(404, "An active hospital was not found.");
  if (details.department && !await Department.exists({ _id: details.department, hospital: details.hospital, isActive: true })) throw new AppError(404, "An active department for this hospital was not found.");
  let user;
  if (email) {
    user = await User.create({ name: details.name, email: email.toLowerCase(), phone: details.phone, role: "doctor", passwordHash: await bcrypt.hash(password, 12) });
  }
  try {
    const doctor = await Doctor.create({ ...details, user: user?._id, approvalStatus: "approved" });
    return response.status(201).json({ doctor });
  } catch (error) {
    if (user) await User.deleteOne({ _id: user._id });
    throw error;
  }
}));

adminRouter.patch("/doctors/:id/approval", validate(z.object({
  status: z.enum(["approved", "rejected"]),
})), asyncHandler(async (request, response) => {
  const doctor = await Doctor.findById(parseId(request.params.id));
  if (!doctor) throw new AppError(404, "Doctor was not found.");
  if (request.body.status === "approved" && doctor.user && !await User.exists({ _id: doctor.user, isActive: true })) {
    throw new AppError(409, "Reactivate this doctor account before approving the registration.");
  }
  doctor.approvalStatus = request.body.status;
  doctor.isActive = request.body.status === "approved";
  await doctor.save();
  return response.json({ doctor: await Doctor.findById(doctor._id).select("+phone +licenseNumber").populate("hospital", "name").populate("department", "name") });
}));

adminRouter.patch("/doctors/:id", validate(z.object({
  name: z.string().trim().min(2).max(100).optional(),
  speciality: z.string().trim().min(2).max(100).optional(),
  degree: z.string().max(120).optional(),
  experience: z.string().max(80).optional(),
  phone: z.string().trim().min(7).max(30).optional(),
  licenseNumber: z.string().trim().min(3).max(80).optional(),
  about: z.string().max(2000).optional(),
  image: z.string().url().max(500).optional(),
  fees: z.number().min(0).max(100000).optional(),
  hospital: z.string().regex(/^[a-f\d]{24}$/i).optional(),
  department: z.string().regex(/^[a-f\d]{24}$/i).optional(),
  isActive: z.boolean().optional(),
})), asyncHandler(async (request, response) => {
  const id = parseId(request.params.id);
  const existing = await Doctor.findById(id);
  if (!existing) throw new AppError(404, "Doctor was not found.");
  const hospitalId = request.body.hospital || existing.hospital;
  if (request.body.hospital && !await Hospital.exists({ _id: hospitalId, isActive: true })) throw new AppError(404, "An active hospital was not found.");
  if (request.body.department && !await Department.exists({ _id: request.body.department, hospital: hospitalId, isActive: true })) throw new AppError(404, "An active department for this hospital was not found.");
  const doctor = await Doctor.findByIdAndUpdate(id, { $set: request.body }, { new: true, runValidators: true });
  if (doctor.user && typeof request.body.isActive === "boolean") {
    await User.updateOne({ _id: doctor.user }, { $set: { isActive: request.body.isActive } });
  }
  return response.json({ doctor: await Doctor.findById(doctor._id).select("+phone +licenseNumber") });
}));

export { doctorsRouter, hospitalsRouter };

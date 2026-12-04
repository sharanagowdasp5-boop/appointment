import { Router } from "express";
import { z } from "zod";
import { Doctor, DoctorAvailability, Hospital } from "../models.js";
import { AppError, asyncHandler, authorize, objectId, requireAuth, validate } from "../middleware.js";
import { isPastSlot } from "../time.js";

const router = Router();
const dayStart = (value) => new Date(`${value}T00:00:00.000Z`);
const escaped = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const approvedDoctorFilter = { isActive: true, $and: [{ $or: [{ approvalStatus: "approved" }, { approvalStatus: { $exists: false } }] }] };
const validDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}, "Enter a valid calendar date.");

router.get("/", asyncHandler(async (request, response) => {
  const filter = { ...approvedDoctorFilter };
  if (request.query.speciality) filter.speciality = new RegExp(`^${escaped(String(request.query.speciality))}$`, "i");
  if (request.query.q) {
    const term = escaped(String(request.query.q).slice(0, 100));
    filter.$or = [{ name: new RegExp(term, "i") }, { speciality: new RegExp(term, "i") }];
  }
  const limit = Math.min(Math.max(Number(request.query.limit) || 100, 1), 100);
  const doctors = await Doctor.find(filter).limit(limit).sort({ name: 1 }).populate("hospital", "name address.city").populate("department", "name");
  return response.json({ doctors });
}));

router.get("/me", requireAuth, authorize("doctor"), asyncHandler(async (request, response) => {
  const doctor = await Doctor.findOne({ user: request.user._id }).select("+phone +licenseNumber").populate("hospital", "name timeZone").populate("department", "name");
  if (!doctor) throw new AppError(404, "Doctor profile was not found.");
  return response.json({ doctor });
}));

router.patch("/me", requireAuth, authorize("doctor"), validate(z.object({
  phone: z.string().trim().min(7).max(30).optional(),
  about: z.string().trim().max(2000).optional(),
  fees: z.number().min(0).max(100000).optional(),
  speciality: z.string().trim().min(2).max(100).optional(),
  degree: z.string().trim().min(2).max(120).optional(),
  experience: z.string().trim().min(1).max(80).optional(),
}).strict().refine((value) => Object.keys(value).length > 0, "Provide at least one profile field to update.")), asyncHandler(async (request, response) => {
  const doctor = await Doctor.findOne({ user: request.user._id });
  if (!doctor) throw new AppError(404, "Doctor profile was not found.");
  const requiresReview = ["speciality", "degree", "experience"].some((field) => request.body[field] !== undefined && request.body[field] !== doctor[field]);
  Object.assign(doctor, request.body);
  if (requiresReview) {
    doctor.approvalStatus = "pending";
    doctor.isActive = false;
  }
  await doctor.save();
  if (request.body.phone) {
    request.user.phone = request.body.phone;
    await request.user.save();
  }
  return response.json({ doctor: await Doctor.findById(doctor._id).select("+phone +licenseNumber").populate("hospital", "name timeZone").populate("department", "name") });
}));

router.get("/:id/availability", asyncHandler(async (request, response) => {
  const id = objectId.safeParse(request.params.id);
  if (!id.success) throw new AppError(400, "A valid doctor ID is required.");
  const from = validDay.safeParse(request.query.from);
  const to = validDay.safeParse(request.query.to);
  if (!from.success || !to.success) throw new AppError(400, "A valid date range is required.");
  const start = dayStart(from.data);
  const end = dayStart(to.data);
  if (end < start || end - start > 31 * 86400000) throw new AppError(400, "Choose a date range of 31 days or less.");
  const doctor = await Doctor.findOne({ _id: id.data, ...approvedDoctorFilter }).populate("hospital", "timeZone");
  if (!doctor) throw new AppError(404, "Doctor was not found.");
  const timeZone = doctor.hospital?.timeZone || "Asia/Kolkata";
  const days = await DoctorAvailability.find({ doctor: id.data, date: { $gte: start, $lte: end } }).sort({ date: 1 }).select("date slots.startAt slots.isBooked");
  const availability = days.map((day) => ({
    date: day.date,
    slots: day.slots.map((slot) => ({ startAt: slot.startAt, isBooked: slot.isBooked || isPastSlot(day.date, slot.startAt, timeZone) })),
  }));
  return response.json({ availability });
}));

router.post("/:id/availability", requireAuth, authorize("doctor", "admin", "super_admin", "hospital_admin"), validate(z.object({
  date: validDay,
  slots: z.array(z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)).min(1).max(24),
})), asyncHandler(async (request, response) => {
  const id = objectId.safeParse(request.params.id);
  if (!id.success) throw new AppError(400, "A valid doctor ID is required.");
  const doctor = await Doctor.findById(id.data).populate("hospital", "timeZone");
  if (!doctor || !doctor.isActive || (doctor.approvalStatus && doctor.approvalStatus !== "approved")) throw new AppError(404, "An approved doctor was not found.");
  if (request.user.role === "doctor" && doctor.user?.toString() !== request.user._id.toString()) throw new AppError(403, "You can only manage your own availability.");
  const date = dayStart(request.body.date);
  const timeZone = doctor.hospital?.timeZone || "Asia/Kolkata";
  if (request.body.slots.some((slot) => isPastSlot(request.body.date, slot, timeZone))) throw new AppError(400, "Availability must contain future time slots.");
  const uniqueSlots = [...new Set(request.body.slots)].sort();
  const existing = await DoctorAvailability.findOne({ doctor: doctor._id, date });
  if (existing?.slots.some((slot) => slot.isBooked)) throw new AppError(409, "Booked appointments prevent changing this day’s schedule.");
  const availability = await DoctorAvailability.findOneAndUpdate(
    { doctor: doctor._id, date },
    { $set: { slots: uniqueSlots.map((startAt) => ({ startAt, isBooked: false })) } },
    { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true },
  );
  return response.status(200).json({ availability });
}));

router.get("/:id", asyncHandler(async (request, response) => {
  const id = objectId.safeParse(request.params.id);
  if (!id.success) throw new AppError(400, "A valid doctor ID is required.");
  const doctor = await Doctor.findOne({ _id: id.data, ...approvedDoctorFilter }).populate("hospital", "name address phone timeZone").populate("department", "name");
  if (!doctor) throw new AppError(404, "Doctor was not found.");
  return response.json({ doctor });
}));

export const hospitalsRouter = Router();
hospitalsRouter.get("/", asyncHandler(async (_request, response) => {
  const hospitals = await Hospital.find({ isActive: true }).sort({ name: 1 }).lean();
  for (const hospital of hospitals) {
    if (hospital.contactDetailsVerified) continue;
    delete hospital.address;
    delete hospital.phone;
    delete hospital.email;
    delete hospital.workingHours;
    delete hospital.emergencyPhone;
    delete hospital.socialLinks;
  }
  return response.json({ hospitals });
}));

export const doctorsRouter = router;
export default router;

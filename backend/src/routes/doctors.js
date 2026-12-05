import { Router } from "express";
import { z } from "zod";
import { Doctor, DoctorAvailability, Hospital } from "../models.js";
import { AppError, asyncHandler, authorize, objectId, requireAuth, requirePatient, validate } from "../middleware.js";
import { hospitalClock, isPastSlot } from "../time.js";
import { approximateTravelMinutes, distanceInKilometers } from "../geo.js";
import { receiveDoctorImage, uploadDoctorImage } from "../doctor-images.js";

const router = Router();
const dayStart = (value) => new Date(`${value}T00:00:00.000Z`);
const shiftDay = (value, days) => {
  const date = dayStart(value);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};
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

router.get("/recommendations/nearby", requireAuth, requirePatient, validate(z.object({
  latitude: z.coerce.number().min(-90).max(90),
  longitude: z.coerce.number().min(-180).max(180),
  speciality: z.string().trim().min(2).max(100).optional(),
}).strict(), "query"), asyncHandler(async (request, response) => {
  const { latitude, longitude, speciality } = request.validatedQuery;
  const filter = { ...approvedDoctorFilter };
  if (speciality) filter.speciality = new RegExp(`^${escaped(speciality)}$`, "i");
  const activeHospitalIds = await Hospital.find({
    isActive: true,
    "location.latitude": { $type: "number" },
    "location.longitude": { $type: "number" },
  }).distinct("_id");
  if (!activeHospitalIds.length) return response.json({ recommendations: [] });
  const doctors = await Doctor.find({ ...filter, hospital: { $in: activeHospitalIds } })
    .select("name speciality image degree experience fees rating hospital")
    .limit(200)
    .populate("hospital", "name location address.city timeZone");
  const locatedDoctors = doctors
    .filter((doctor) => Number.isFinite(doctor.hospital?.location?.latitude) && Number.isFinite(doctor.hospital?.location?.longitude))
    .map((doctor) => ({
      doctor,
      distanceKm: distanceInKilometers(
        { latitude, longitude },
        doctor.hospital.location,
      ),
    }))
    .filter((item) => item.distanceKm !== null)
    .sort((left, right) => left.distanceKm - right.distanceKm);
  if (!locatedDoctors.length) return response.json({ recommendations: [] });

  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const scheduleStart = new Date(today);
  scheduleStart.setUTCDate(scheduleStart.getUTCDate() - 1);
  const scheduleEnd = new Date(today);
  scheduleEnd.setUTCDate(scheduleEnd.getUTCDate() + 7);
  const doctorIds = locatedDoctors.map(({ doctor }) => doctor._id);
  const schedules = await DoctorAvailability.find({
    doctor: { $in: doctorIds },
    date: { $gte: scheduleStart, $lte: scheduleEnd },
    "slots.isBooked": false,
  }).sort({ date: 1 }).select("doctor date slots");
  const doctorsById = new Map(locatedDoctors.map(({ doctor }) => [doctor._id.toString(), doctor]));
  const schedulesByDoctor = new Map();
  for (const schedule of schedules) {
    const doctor = doctorsById.get(schedule.doctor.toString());
    if (!doctor) continue;
    const timeZone = doctor.hospital.timeZone || "Asia/Kolkata";
    const localDate = schedule.date.toISOString().slice(0, 10);
    const localToday = hospitalClock(timeZone).date;
    if (localDate < localToday || localDate > shiftDay(localToday, 6)) continue;
    const slots = schedule.slots
      .filter((slot) => !slot.isBooked && !isPastSlot(schedule.date, slot.startAt, timeZone))
      .map((slot) => ({ date: schedule.date, startAt: slot.startAt }))
      .sort((left, right) => left.startAt.localeCompare(right.startAt));
    if (!slots.length) continue;
    const key = schedule.doctor.toString();
    schedulesByDoctor.set(key, [...(schedulesByDoctor.get(key) || []), ...slots]);
  }

  const recommendations = locatedDoctors
    .map(({ doctor, distanceKm }) => {
      const availableSlots = schedulesByDoctor.get(doctor._id.toString()) || [];
      const rating = doctor.rating || 0;
      const experienceYears = Number.parseInt(doctor.experience, 10) || 0;
      const score = (availableSlots.length ? 50 : 0)
        + Math.max(0, 30 - distanceKm) / 30 * 30
        + rating / 5 * 15
        + Math.min(experienceYears, 20) / 20 * 5;
      return {
        ...doctor.toObject(),
        distanceKm: Math.round(distanceKm * 10) / 10,
        approximateTravelMinutes: approximateTravelMinutes(distanceKm),
        availableSlots,
        recommendationScore: Math.round(score * 10) / 10,
      };
    })
    .filter((doctor) => doctor.availableSlots.length > 0)
    .sort((left, right) => right.recommendationScore - left.recommendationScore)
    .slice(0, 20);
  return response.json({ recommendations });
}));

router.get("/me", requireAuth, authorize("doctor"), asyncHandler(async (request, response) => {
  const doctor = await Doctor.findOne({ user: request.user._id }).select("+phone +licenseNumber").populate("hospital", "name timeZone").populate("department", "name");
  if (!doctor) throw new AppError(404, "Doctor profile was not found.");
  return response.json({ doctor });
}));

router.post("/me/image", requireAuth, authorize("doctor"), receiveDoctorImage, asyncHandler(async (request, response) => {
  const doctor = await Doctor.findOne({ user: request.user._id });
  if (!doctor) throw new AppError(404, "Doctor profile was not found.");
  doctor.image = await uploadDoctorImage(request.file, doctor._id.toString());
  await doctor.save();
  return response.json({ doctor: await Doctor.findById(doctor._id).select("+phone +licenseNumber").populate("hospital", "name timeZone").populate("department", "name") });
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

router.post("/:id/availability", requireAuth, authorize("doctor", "staff_admin", "admin", "super_admin", "hospital_admin"), validate(z.object({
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
  const doctor = await Doctor.findOne({ _id: id.data, ...approvedDoctorFilter }).populate("hospital", "name address phone timeZone location").populate("department", "name");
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

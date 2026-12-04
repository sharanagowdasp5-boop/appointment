import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { Appointment, Department, Doctor, Hospital, NewsletterSubscription, Patient, Payment, Specialization, User } from "../models.js";
import { AppError, asyncHandler, authorize, objectId, requireAuth, validate } from "../middleware.js";
import { doctorsRouter, hospitalsRouter } from "./doctors.js";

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
adminRouter.use(requireAuth, authorize("admin", "super_admin", "hospital_admin", "receptionist"));

adminRouter.get("/hospitals", asyncHandler(async (_request, response) => response.json({
  hospitals: await Hospital.find().sort({ name: 1 }),
})));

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
  email: z.string().email().max(254).or(z.literal("")).optional(),
  workingHours: z.string().max(200).optional(),
  socialLinks: socialLinksSchema.optional(),
  contactDetailsVerified: z.boolean().optional(),
  timeZone: timeZoneSchema.optional(),
  address: hospitalAddressSchema.optional(),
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
  email: z.string().email().max(254).or(z.literal("")).optional(),
  workingHours: z.string().max(200).optional(),
  socialLinks: socialLinksSchema.optional(),
  contactDetailsVerified: z.boolean().optional(),
  timeZone: timeZoneSchema.optional(),
  isActive: z.boolean().optional(),
  address: hospitalAddressSchema.optional(),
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
  const since = new Date(today);
  since.setDate(today.getDate() - 29);
  const [totalPatients, totalDoctors, totalAppointments, pendingAppointments, booked, completed, pendingDoctorApprovals, revenue, bySpeciality, daily] = await Promise.all([
    Patient.countDocuments(),
    Doctor.countDocuments({ isActive: true, $or: [{ approvalStatus: "approved" }, { approvalStatus: { $exists: false } }] }),
    Appointment.countDocuments(),
    Appointment.countDocuments({ status: "pending" }),
    Appointment.countDocuments({ status: { $in: ["pending", "confirmed"] } }),
    Appointment.countDocuments({ status: "completed" }),
    Doctor.countDocuments({ approvalStatus: "pending" }),
    Payment.aggregate([{ $match: { status: "paid" } }, { $group: { _id: null, total: { $sum: "$amount" } } }]),
    Appointment.aggregate([{ $match: { date: { $gte: since }, status: { $nin: ["cancelled", "rejected"] } } }, { $lookup: { from: "doctors", localField: "doctor", foreignField: "_id", as: "doctor" } }, { $unwind: "$doctor" }, { $group: { _id: "$doctor.speciality", appointments: { $sum: 1 } } }, { $sort: { appointments: -1 } }, { $limit: 8 }]),
    Appointment.aggregate([{ $match: { date: { $gte: since }, status: { $nin: ["cancelled", "rejected"] } } }, { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$date" } }, appointments: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
  ]);
  const count = daily.reduce((total, item) => total + item.appointments, 0);
  return response.json({
    metrics: { totalPatients, totalDoctors, totalAppointments, pendingAppointments, pendingDoctorApprovals, upcomingAppointments: booked, completedAppointments: completed, revenue: revenue[0]?.total || 0 },
    demand: { periodDays: 30, daily, specialties: bySpeciality, forecastNext30Days: Math.round(count / 30 * 30) },
  });
}));

adminRouter.get("/users", asyncHandler(async (request, response) => {
  const page = Math.max(Number(request.query.page) || 1, 1);
  const users = await User.find().select("name email role isActive createdAt").sort({ createdAt: -1 }).skip((page - 1) * 25).limit(25);
  return response.json({ users, page, pageSize: 25 });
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
  return response.json({ user });
}));

adminRouter.get("/doctors", asyncHandler(async (_request, response) => response.json({ doctors: await Doctor.find().select("+phone +licenseNumber").populate("hospital", "name").populate("department", "name") })));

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

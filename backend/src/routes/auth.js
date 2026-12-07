import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { Doctor, Patient, User } from "../models.js";
import { AppError, asyncHandler, requireAuth, validate } from "../middleware.js";
import { receiveDoctorImage, uploadDoctorImage } from "../doctor-images.js";

const router = Router();
const loginLimit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: "draft-7", legacyHeaders: false });
const registrationLimit = rateLimit({ windowMs: 60 * 60 * 1000, limit: 8, standardHeaders: "draft-7", legacyHeaders: false });
const credentials = z.object({
  email: z.string().email().max(254).transform((value) => value.toLowerCase().trim()),
  password: z.string().min(8).max(128),
});
const ADMIN_ROLES = ["staff_admin", "admin", "super_admin", "hospital_admin", "receptionist"];
const MAX_LOGIN_ATTEMPTS = 5;
const LOGIN_LOCK_MS = 15 * 60 * 1000;
const phone = z.string().trim().min(7).max(30);
export const patientRegistrationSchema = credentials.extend({
  role: z.literal("patient"),
  name: z.string().trim().min(2).max(80),
  phone,
  age: z.coerce.number().int().min(1).max(120),
  gender: z.enum(["female", "male", "other", "prefer-not-to-say"]),
}).strict();
export const doctorRegistrationSchema = credentials.extend({
  role: z.literal("doctor"),
  name: z.string().trim().min(2).max(80),
  phone,
  speciality: z.string().trim().min(2).max(100),
  degree: z.string().trim().min(2).max(120),
  experience: z.string().trim().min(1).max(80),
  fees: z.coerce.number().min(0).max(100000),
  licenseNumber: z.string().trim().min(3).max(80),
}).strict();
export const registrationSchema = z.discriminatedUnion("role", [patientRegistrationSchema, doctorRegistrationSchema]);
const profileSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  phone: phone.optional(),
  age: z.coerce.number().int().min(1).max(120).optional(),
  gender: z.enum(["female", "male", "other", "prefer-not-to-say"]).optional(),
}).strict().refine((value) => Object.keys(value).length > 0, "Provide at least one profile field to update.");

function issueToken(user) {
  const expiresIn = ADMIN_ROLES.includes(user.role)
    ? (process.env.ADMIN_JWT_EXPIRES_IN || "2h")
    : (process.env.JWT_EXPIRES_IN || "1d");
  return jwt.sign(
    { sub: user._id.toString(), role: user.role, tokenVersion: user.tokenVersion || 0 },
    process.env.JWT_SECRET,
    { expiresIn },
  );
}

function publicUser(user) {
  return { id: user._id, name: user.name, email: user.email, phone: user.phone || "", role: user.role };
}

router.post("/register", registrationLimit, receiveDoctorImage, validate(registrationSchema), asyncHandler(async (request, response) => {
  const { name, email, password, role } = request.body;
  if (await User.exists({ email })) throw new AppError(409, "An account with this email already exists.");
  const passwordHash = await bcrypt.hash(password, 12);
  const user = await User.create({ name, email, phone: request.body.phone, passwordHash, role });
  try {
    if (role === "patient") {
      await Patient.create({
        user: user._id,
        phone: request.body.phone,
        age: request.body.age,
        gender: request.body.gender,
      });
    } else {
      const doctor = await Doctor.create({
        user: user._id,
        name,
        phone: request.body.phone,
        speciality: request.body.speciality,
        degree: request.body.degree,
        experience: request.body.experience,
        fees: request.body.fees,
        licenseNumber: request.body.licenseNumber,
        approvalStatus: "pending",
        isActive: false,
      });
      if (request.file) {
        doctor.image = await uploadDoctorImage(request.file, doctor._id.toString());
        await doctor.save();
      }
    }
  } catch (error) {
    await Doctor.deleteOne({ user: user._id });
    await User.deleteOne({ _id: user._id });
    throw error;
  }
  return response.status(201).json({ token: issueToken(user), user: publicUser(user) });
}));

router.post("/login", loginLimit, validate(credentials), asyncHandler(async (request, response) => {
  const user = await User.findOne({ email: request.body.email }).select("+passwordHash +failedLoginAttempts +lockedUntil +tokenVersion");
  if (!user || !user.isActive) {
    throw new AppError(401, "Email or password is incorrect.");
  }
  if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
    throw new AppError(423, "This account is temporarily locked after repeated failed login attempts.");
  }
  if (!(await bcrypt.compare(request.body.password, user.passwordHash))) {
    user.failedLoginAttempts = (user.failedLoginAttempts || 0) + 1;
    if (user.failedLoginAttempts >= MAX_LOGIN_ATTEMPTS) {
      user.lockedUntil = new Date(Date.now() + LOGIN_LOCK_MS);
    }
    await user.save();
    throw new AppError(401, "Email or password is incorrect.");
  }
  user.failedLoginAttempts = 0;
  user.lockedUntil = null;
  user.lastLoginAt = new Date();
  await user.save();
  return response.json({ token: issueToken(user), user: publicUser(user) });
}));

router.get("/me", requireAuth, (request, response) => response.json({ user: publicUser(request.user) }));

router.get("/profile", requireAuth, asyncHandler(async (request, response) => {
  const patient = request.user.role === "patient" ? await Patient.findOne({ user: request.user._id }) : null;
  return response.json({ user: publicUser(request.user), patient });
}));

router.patch("/me", requireAuth, validate(profileSchema), asyncHandler(async (request, response) => {
  const { name, phone: phoneNumber, age, gender } = request.body;
  if (request.user.role !== "patient" && (age !== undefined || gender !== undefined)) {
    throw new AppError(400, "Age and gender can only be updated on a patient account.");
  }
  const patient = request.user.role === "patient" ? await Patient.findOne({ user: request.user._id }) : null;
  const doctor = request.user.role === "doctor" ? await Doctor.findOne({ user: request.user._id }) : null;
  if (request.user.role === "patient" && !patient) throw new AppError(404, "Patient profile was not found.");
  if (request.user.role === "doctor" && !doctor) throw new AppError(404, "Doctor profile was not found.");

  if (name) request.user.name = name;
  if (phoneNumber) request.user.phone = phoneNumber;
  await request.user.save();

  if (patient) {
    if (phoneNumber) patient.phone = phoneNumber;
    if (age !== undefined) patient.age = age;
    if (gender) patient.gender = gender;
    await patient.save();
  } else if (doctor && (name || phoneNumber)) {
    if (name) doctor.name = name;
    if (phoneNumber) doctor.set("phone", phoneNumber);
    if (name) {
      doctor.approvalStatus = "pending";
      doctor.isActive = false;
    }
    await doctor.save();
  }
  return response.json({ user: publicUser(request.user) });
}));

export default router;

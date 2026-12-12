import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { Doctor, Patient, ReceptionistAttendance, User } from "../models/index.js";
import { AppError, asyncHandler, requireAuth, validate } from "../middleware/index.js";
import { receiveDoctorImage, uploadDoctorImage } from "../services/doctor-images.js";

const canonicalRoles = Object.freeze({
  patient: "patient",
  doctor: "doctor",
  receptionist: "receptionist",
  hospital_admin: "hospital_admin",
  hospitaladmin: "hospital_admin",
  super_admin: "super_admin",
  superadmin: "super_admin",
  staff_admin: "super_admin",
  staffadmin: "super_admin",
  admin: "super_admin",
});
const PORTAL_ACCOUNT_ROLES = Object.freeze({
  patient: ["patient"],
  doctor: ["doctor"],
  receptionist: ["receptionist"],
  hospital_admin: ["hospital_admin"],
  super_admin: ["super_admin"],
});
const ROLE_LABELS = Object.freeze({
  patient: "Patient",
  doctor: "Doctor",
  receptionist: "Receptionist",
  hospital_admin: "Hospital Admin",
  super_admin: "Super Admin",
});
const ADMIN_ROLES = ["staff_admin", "admin", "super_admin", "hospital_admin", "receptionist"];
const MAX_LOGIN_ATTEMPTS = 5;
const LOGIN_LOCK_MS = 15 * 60 * 1000;
export function normalizeUserRole(role) {
  const key = String(role || "").normalize("NFKC").trim().toLowerCase().replace(/[\s-]+/g, "_");
  return canonicalRoles[key] || null;
}
export function isAccountAllowedForPortal(role, portalRole) {
  const canonicalRole = normalizeUserRole(role);
  return Boolean(canonicalRole && PORTAL_ACCOUNT_ROLES[portalRole]?.includes(canonicalRole));
}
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
  const hospitalId = user.hospital?._id?.toString?.() || user.hospital?.toString?.() || null;
  return { id: user._id, name: user.name, email: user.email, phone: user.phone || "", role: normalizeUserRole(user.role), hospitalId };
}

export async function authCurrentUser(request, response) {
  return response.json({ user: publicUser(request.user) });
}

export async function authHandler1(request, response) {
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
}

export async function authHandler2(request, response) {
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
  const role = normalizeUserRole(user.role);
  if (!role) throw new AppError(403, "This account has no recognized role. Contact an administrator.");
  if (["hospital_admin", "receptionist"].includes(role) && !user.hospital) {
    throw new AppError(403, `Your ${ROLE_LABELS[role]} account is not assigned to a hospital. Contact a system administrator.`);
  }
  if (request.body.portalRole && !isAccountAllowedForPortal(role, request.body.portalRole)) {
    throw new AppError(403, `This account is registered as ${ROLE_LABELS[role]}. Select the matching portal.`);
  }
  user.role = role;
  user.failedLoginAttempts = 0;
  user.lockedUntil = null;
  const signedInAt = new Date();
  user.lastLoginAt = signedInAt;
  await user.save();
  if (request.body.portalRole === "receptionist") {
    await ReceptionistAttendance.create({
      receptionist: user._id,
      hospital: user.hospital || undefined,
      shiftStartTime: request.body.shiftStartTime,
      signedInAt,
    });
  }
  return response.json({ token: issueToken(user), user: publicUser(user) });
}

export async function authHandler3(request, response) {
  const patient = request.user.role === "patient" ? await Patient.findOne({ user: request.user._id }) : null;
  return response.json({ user: publicUser(request.user), patient });
}

export async function authHandler4(request, response) {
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
}

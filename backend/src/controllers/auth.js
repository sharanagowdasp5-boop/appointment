import { createHash } from "node:crypto";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { AuditLog, Doctor, Hospital, Patient, ReceptionistAttendance, User } from "../models/index.js";
import { AppError, asyncHandler, requireAuth, validate } from "../middleware/index.js";
import { receiveDoctorImage, uploadDoctorImage } from "../services/doctor-images.js";
import { bootstrapSuperAdminSchema, isStrongAdminPassword, STRONG_ADMIN_PASSWORD_MESSAGE } from "../validators/auth.js";

const canonicalRoles = Object.freeze({
  patient: "patient",
  doctor: "doctor",
  nurse: "nurse",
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
  nurse: ["nurse"],
  receptionist: ["receptionist"],
  hospital_admin: ["hospital_admin"],
  super_admin: ["super_admin"],
});
const ROLE_LABELS = Object.freeze({
  patient: "Patient",
  doctor: "Doctor",
  nurse: "Nurse",
  receptionist: "Receptionist",
  hospital_admin: "Hospital Admin",
  super_admin: "Super Admin",
});
const PLATFORM_ADMIN_ROLES = Object.freeze(["staff_admin", "admin", "super_admin"]);
const INITIAL_SUPER_ADMIN_BOOTSTRAP_KEY = "initial-super-admin";
const ADMIN_BOOTSTRAP_UNAVAILABLE_MESSAGE = "Initial Super Admin setup is no longer available.";
const ADMIN_ROLES = ["staff_admin", "admin", "super_admin", "hospital_admin", "receptionist", "nurse"];
const DEFAULT_LOGIN_MAX_FAILED_ATTEMPTS = 5;
const DEFAULT_LOGIN_LOCK_DURATION_MINUTES = 15;
const MAX_LOGIN_LOCK_DURATION_MINUTES = Math.floor(Number.MAX_SAFE_INTEGER / 60_000);
let adminBootstrapInFlight = false;

export function readPositiveIntegerSetting(name, fallback, max = Number.MAX_SAFE_INTEGER) {
  const rawValue = process.env[name];
  if (rawValue === undefined || rawValue.trim() === "") return fallback;
  const value = Number(rawValue);
  if (!Number.isSafeInteger(value) || value < 1 || value > max) {
    throw new Error(`${name} must be a positive integer no greater than ${max}.`);
  }
  return value;
}

const MAX_LOGIN_ATTEMPTS = readPositiveIntegerSetting("LOGIN_MAX_FAILED_ATTEMPTS", DEFAULT_LOGIN_MAX_FAILED_ATTEMPTS, 1000);
const LOGIN_LOCK_MS = readPositiveIntegerSetting(
  "LOGIN_LOCK_DURATION_MINUTES",
  DEFAULT_LOGIN_LOCK_DURATION_MINUTES,
  MAX_LOGIN_LOCK_DURATION_MINUTES,
) * 60_000;
export const LOGIN_SECURITY = Object.freeze({
  maxFailedAttempts: MAX_LOGIN_ATTEMPTS,
  lockDurationMs: LOGIN_LOCK_MS,
});

const normalizePhoneIdentity = (phone) => phone.replace(/\D/g, "");
const phoneFormatPattern = (phoneIdentity) => new RegExp(`^[+\\s().-]*${phoneIdentity.split("").join("[\\s().-]*")}[+\\s().-]*$`);

async function writeFailedLoginAudit(user, reason, failedLoginAttempts = 0) {
  await AuditLog.create({
    ...(user?._id ? { actor: user._id, resourceId: user._id } : {}),
    action: "auth.login_failed",
    resourceType: user ? "User" : "Authentication",
    metadata: { reason, failedLoginAttempts },
  });
}

function throwAccountLocked(response, lockedUntil) {
  const retryAfterSeconds = Math.max(1, Math.ceil((lockedUntil.getTime() - Date.now()) / 1000));
  response.set("Retry-After", String(retryAfterSeconds));
  throw new AppError(
    423,
    "This account is temporarily locked after repeated failed login attempts.",
    { lockedUntil: lockedUntil.toISOString(), retryAfterSeconds },
  );
}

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
  const phone = request.body.phone.trim();
  const phoneIdentity = normalizePhoneIdentity(phone);
  if (await User.exists({
    $or: [
      { phoneIdentity },
      { phone: { $regex: phoneFormatPattern(phoneIdentity) } },
    ],
  })) {
    throw new AppError(409, "An account with this mobile number already exists.");
  }
  const passwordHash = await bcrypt.hash(password, 12);
  let user;
  try {
    user = await User.create({ name, email, phone, phoneIdentity, passwordHash, role });
  } catch (error) {
    if (error?.code === 11000) {
      if (error.keyPattern?.email || error.keyValue?.email) {
        throw new AppError(409, "An account with this email already exists.");
      }
      if (error.keyPattern?.phoneIdentity || error.keyValue?.phoneIdentity) {
        throw new AppError(409, "An account with this mobile number already exists.");
      }
    }
    throw error;
  }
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
    await Patient.deleteOne({ user: user._id });
    await User.deleteOne({ _id: user._id });
    throw error;
  }
  return response.status(201).json({ token: issueToken(user), user: publicUser(user) });
}

export async function authHandler2(request, response) {
  const user = await User.findOne({ email: request.body.email }).select("+passwordHash +failedLoginAttempts +lockedUntil +tokenVersion");
  if (!user) {
    await writeFailedLoginAudit(null, "unknown_account");
    throw new AppError(401, "Email or password is incorrect.");
  }
  if (!user.isActive) {
    await writeFailedLoginAudit(user, "inactive_account", user.failedLoginAttempts || 0);
    throw new AppError(401, "Email or password is incorrect.");
  }
  const now = new Date();
  if (user.lockedUntil && user.lockedUntil.getTime() > now.getTime()) {
    await writeFailedLoginAudit(user, "account_locked", user.failedLoginAttempts || 0);
    return throwAccountLocked(response, user.lockedUntil);
  }
  if (user.lockedUntil) {
    await User.updateOne(
      { _id: user._id, lockedUntil: { $lte: now } },
      { $set: { failedLoginAttempts: 0, lockedUntil: null } },
    );
    user.failedLoginAttempts = 0;
    user.lockedUntil = null;
  }
  if (!(await bcrypt.compare(request.body.password, user.passwordHash))) {
    const failedAt = new Date();
    const incrementedUser = await User.findOneAndUpdate(
      {
        _id: user._id,
        $or: [
          { lockedUntil: null },
          { lockedUntil: { $lte: failedAt } },
        ],
      },
      { $inc: { failedLoginAttempts: 1 } },
      { new: true },
    ).select("+failedLoginAttempts +lockedUntil");
    if (!incrementedUser) {
      const currentUser = await User.findById(user._id).select("+lockedUntil +failedLoginAttempts");
      if (currentUser?.lockedUntil && currentUser.lockedUntil.getTime() > Date.now()) {
        await writeFailedLoginAudit(currentUser, "account_locked", currentUser.failedLoginAttempts || 0);
        return throwAccountLocked(response, currentUser.lockedUntil);
      }
      await writeFailedLoginAudit(user, "invalid_credentials", user.failedLoginAttempts || 0);
      throw new AppError(401, "Email or password is incorrect.");
    }
    let accountState = incrementedUser;
    if ((incrementedUser.failedLoginAttempts || 0) >= MAX_LOGIN_ATTEMPTS) {
      const lockedUntil = new Date(Date.now() + LOGIN_LOCK_MS);
      accountState = await User.findOneAndUpdate(
        {
          _id: user._id,
          failedLoginAttempts: { $gte: MAX_LOGIN_ATTEMPTS },
          $or: [
            { lockedUntil: null },
            { lockedUntil: { $lte: failedAt } },
          ],
        },
        { $set: { lockedUntil } },
        { new: true },
      ).select("+failedLoginAttempts +lockedUntil");
      if (!accountState) {
        accountState = await User.findById(user._id).select("+failedLoginAttempts +lockedUntil");
      }
    }
    const failedLoginAttempts = accountState?.failedLoginAttempts || incrementedUser.failedLoginAttempts || 0;
    await writeFailedLoginAudit(user, "invalid_credentials", failedLoginAttempts);
    if (accountState?.lockedUntil && accountState.lockedUntil.getTime() > Date.now()) {
      return throwAccountLocked(response, accountState.lockedUntil);
    }
    throw new AppError(401, "Email or password is incorrect.");
  }
  const role = normalizeUserRole(user.role);
  if (!role) throw new AppError(403, "This account has no recognized role. Contact an administrator.");
  if (["hospital_admin", "receptionist", "nurse"].includes(role) && !user.hospital) {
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
  return response.json({
    success: true,
    message: "Login successful",
    token: issueToken(user),
    user: publicUser(user),
  });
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

export async function getHospitalAdminInvitation(request, response) {
  const token = String(request.query.token || "").trim();
  if (!token || token.length < 32) {
    throw new AppError(400, "A valid activation token is required.");
  }
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const user = await User.findOne({
    invitationTokenHash: tokenHash,
    role: "hospital_admin",
    accountStatus: "pending_activation",
    invitationExpiresAt: { $gt: new Date() },
  }).populate("hospital", "name hospitalName shortName verificationStatus address.city");

  if (!user || !user.hospital) {
    throw new AppError(404, "This Hospital Admin invitation is invalid or has expired.");
  }
  if (user.hospital.verificationStatus && user.hospital.verificationStatus !== "approved") {
    throw new AppError(409, "This hospital registration is not currently approved for activation.");
  }

  return response.json({
    invitation: {
      name: user.name,
      email: user.email,
      phone: user.phone || "",
      hospital: {
        _id: user.hospital._id,
        name: user.hospital.hospitalName || user.hospital.name,
        shortName: user.hospital.shortName || "",
        city: user.hospital.address?.city || "",
      },
    },
  });
}

export async function activateHospitalAdmin(request, response) {
  const tokenHash = createHash("sha256").update(request.body.token).digest("hex");
  const user = await User.findOne({
    invitationTokenHash: tokenHash,
    role: "hospital_admin",
    accountStatus: "pending_activation",
    invitationExpiresAt: { $gt: new Date() },
  }).select("+tokenVersion +invitationTokenHash +invitationExpiresAt");

  if (!user) {
    throw new AppError(404, "This Hospital Admin invitation link is invalid or has expired.");
  }
  const hospital = await Hospital.findById(user.hospital);
  if (!hospital || (hospital.verificationStatus && hospital.verificationStatus !== "approved")) {
    throw new AppError(409, "The assigned hospital must be approved before you can activate this account.");
  }

  user.passwordHash = await bcrypt.hash(request.body.password, 12);
  if (request.body.name) user.name = request.body.name;
  if (request.body.phone) user.phone = request.body.phone;
  user.isActive = true;
  user.accountStatus = "active";
  user.activatedAt = new Date();
  user.invitationTokenHash = undefined;
  user.invitationExpiresAt = undefined;
  user.lastLoginAt = new Date();
  await user.save();

  if (hospital.isActive !== true) {
    hospital.isActive = true;
    await hospital.save();
  }

  if (mongoose.connection.readyState === 1 || AuditLog.create?.mock) {
    await AuditLog.create({
      actor: user._id,
      action: "hospital_admin.activated",
      resourceType: "Hospital",
      resourceId: hospital._id,
      metadata: { hospitalId: hospital._id.toString(), userId: user._id.toString() },
    });
  }

  return response.json({
    token: issueToken(user),
    user: publicUser(user),
    hospital: {
      _id: hospital._id,
      name: hospital.hospitalName || hospital.name,
      verificationStatus: hospital.verificationStatus,
      isActive: hospital.isActive,
    },
  });
}

function isEnvAdminConfigured() {
  return Boolean(process.env.ADMIN_EMAIL?.trim() && process.env.ADMIN_PASSWORD);
}

function isUserStoreReady() {
  return mongoose.connection.readyState === 1 || Boolean(User.exists?.mock);
}

async function hasExistingPlatformAdmin() {
  return Boolean(await User.exists({ role: { $in: PLATFORM_ADMIN_ROLES } }));
}

export async function getAdminBootstrapStatus(_request, response) {
  response.set("Cache-Control", "no-store");
  if (isEnvAdminConfigured() || !isUserStoreReady()) {
    return response.json({ canBootstrap: false });
  }
  const canBootstrap = !(await hasExistingPlatformAdmin());
  return response.json({ canBootstrap });
}

export async function ensureAdminBootstrapAllowed(_request, _response, next) {
  if (isEnvAdminConfigured()) {
    throw new AppError(403, ADMIN_BOOTSTRAP_UNAVAILABLE_MESSAGE);
  }
  if (!isUserStoreReady()) {
    throw new AppError(503, "Database connection is required before creating the initial Super Admin account.");
  }
  if (await hasExistingPlatformAdmin()) {
    throw new AppError(403, ADMIN_BOOTSTRAP_UNAVAILABLE_MESSAGE);
  }
  return next();
}

export async function bootstrapSuperAdmin(request, response) {
  response.set("Cache-Control", "no-store");
  if (isEnvAdminConfigured()) {
    throw new AppError(403, ADMIN_BOOTSTRAP_UNAVAILABLE_MESSAGE);
  }
  if (!isUserStoreReady()) {
    throw new AppError(503, "Database connection is required before creating the initial Super Admin account.");
  }
  if (adminBootstrapInFlight) {
    throw new AppError(403, ADMIN_BOOTSTRAP_UNAVAILABLE_MESSAGE);
  }

  adminBootstrapInFlight = true;
  let createdUser = null;
  try {
    if (await hasExistingPlatformAdmin()) {
      throw new AppError(403, ADMIN_BOOTSTRAP_UNAVAILABLE_MESSAGE);
    }

    const { name, email, password } = request.body;
    if (await User.exists({ email })) {
      throw new AppError(409, "An account with this email already exists.");
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const now = new Date();
    try {
      createdUser = await User.create({
        name,
        email,
        passwordHash,
        role: "super_admin",
        isActive: true,
        accountStatus: "active",
        activatedAt: now,
        lastLoginAt: now,
        bootstrapKey: INITIAL_SUPER_ADMIN_BOOTSTRAP_KEY,
      });
    } catch (error) {
      if (error?.code === 11000 && error?.keyPattern?.bootstrapKey) {
        throw new AppError(403, ADMIN_BOOTSTRAP_UNAVAILABLE_MESSAGE);
      }
      if (error?.code === 11000 && error?.keyPattern?.email) {
        throw new AppError(409, "An account with this email already exists.");
      }
      throw error;
    }

    if (typeof User.countDocuments === "function" && (mongoose.connection.readyState === 1 || User.countDocuments?.mock)) {
      const platformAdminCount = await User.countDocuments({ role: { $in: PLATFORM_ADMIN_ROLES } });
      if (platformAdminCount > 1) {
        await User.deleteOne({ _id: createdUser._id });
        createdUser = null;
        throw new AppError(403, ADMIN_BOOTSTRAP_UNAVAILABLE_MESSAGE);
      }
    }

    if (mongoose.connection.readyState === 1 || AuditLog.create?.mock) {
      await AuditLog.create({
        actor: createdUser._id,
        action: "auth.super_admin_bootstrapped",
        resourceType: "User",
        resourceId: createdUser._id,
        metadata: { userId: createdUser._id.toString() },
      });
    }

    return response.status(201).json({
      success: true,
      message: "Initial Super Admin account created.",
      token: issueToken(createdUser),
      user: publicUser(createdUser),
    });
  } finally {
    adminBootstrapInFlight = false;
  }
}

export async function ensureInitialEnvSuperAdmin() {
  if (!isEnvAdminConfigured() || !isUserStoreReady()) {
    return { status: "skipped_unconfigured" };
  }
  if (await hasExistingPlatformAdmin()) {
    return { status: "skipped_exists" };
  }

  const parsedEmail = bootstrapSuperAdminSchema.shape.email.safeParse(process.env.ADMIN_EMAIL);
  const password = process.env.ADMIN_PASSWORD;
  if (!parsedEmail.success || !isStrongAdminPassword(password)) {
    console.warn(`Skipping initial Super Admin provisioning from environment variables: provide a valid ADMIN_EMAIL and ADMIN_PASSWORD (${STRONG_ADMIN_PASSWORD_MESSAGE})`);
    return { status: "invalid_config" };
  }

  const email = parsedEmail.data;
  if (await User.exists({ email })) {
    console.warn("Skipping initial Super Admin provisioning: configured ADMIN_EMAIL belongs to an existing account.");
    return { status: "email_conflict" };
  }

  const rawName = process.env.ADMIN_NAME?.trim() || "MediBook Super Admin";
  const name = rawName.length >= 2 && rawName.length <= 80 ? rawName : "MediBook Super Admin";
  const passwordHash = await bcrypt.hash(password, 12);
  try {
    await User.create({
      name,
      email,
      passwordHash,
      role: "super_admin",
      isActive: true,
      accountStatus: "active",
      activatedAt: new Date(),
      bootstrapKey: INITIAL_SUPER_ADMIN_BOOTSTRAP_KEY,
    });
    console.log("Configured initial Super Admin account created in MongoDB.");
    return { status: "created" };
  } catch (error) {
    if (error?.code === 11000 && error?.keyPattern?.bootstrapKey) {
      return { status: "skipped_exists" };
    }
    if (error?.code === 11000 && error?.keyPattern?.email) {
      return { status: "email_conflict" };
    }
    throw error;
  }
}

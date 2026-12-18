import { z } from "zod";

const credentials = z.object({
  email: z.string().email().max(254).transform((value) => value.toLowerCase().trim()),
  password: z.string().min(8).max(128),
});
export const loginSchema = z.object({
  email: credentials.shape.email,
  password: credentials.shape.password,
  portalRole: z.enum(["patient", "doctor", "nurse", "receptionist", "hospital_admin", "super_admin"]).optional(),
  shiftStartTime: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, "Enter a valid shift start time.").optional(),
}).strict().superRefine((value, context) => {
  if (value.portalRole === "receptionist" && !value.shiftStartTime) {
    context.addIssue({ code: "custom", path: ["shiftStartTime"], message: "Enter your shift start time." });
  }
  if (value.portalRole !== "receptionist" && value.shiftStartTime !== undefined) {
    context.addIssue({ code: "custom", path: ["shiftStartTime"], message: "Shift start time is only used for receptionist sign-in." });
  }
});
const phone = z.string()
  .trim()
  .min(7)
  .max(30)
  .regex(/^[+]?[\d\s().-]+$/, "Enter a valid phone number.")
  .refine((value) => {
    const digits = value.replace(/\D/g, "").length;
    return digits >= 7 && digits <= 15;
  }, "Phone numbers must contain 7 to 15 digits.");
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
export const profileSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  phone: phone.optional(),
  age: z.coerce.number().int().min(1).max(120).optional(),
  gender: z.enum(["female", "male", "other", "prefer-not-to-say"]).optional(),
}).strict().refine((value) => Object.keys(value).length > 0, "Provide at least one profile field to update.");

export const activateHospitalAdminSchema = z.object({
  token: z.string().trim().min(32).max(200),
  password: z.string().min(12).max(128),
  name: z.string().trim().min(2).max(80).optional(),
  phone: phone.optional(),
}).strict();

export const STRONG_ADMIN_PASSWORD_MESSAGE = "Password must be at least 16 characters and include uppercase, lowercase, a number, and a symbol.";

export function isStrongAdminPassword(password) {
  return typeof password === "string"
    && password.length >= 16
    && password.length <= 128
    && /[a-z]/.test(password)
    && /[A-Z]/.test(password)
    && /\d/.test(password)
    && /[^A-Za-z0-9]/.test(password);
}

export const bootstrapSuperAdminSchema = z.object({
  name: z.string().trim().min(2, "Enter a full name of at least 2 characters.").max(80),
  email: credentials.shape.email,
  password: z.string()
    .min(16, STRONG_ADMIN_PASSWORD_MESSAGE)
    .max(128, "Password must be 128 characters or fewer.")
    .refine(isStrongAdminPassword, STRONG_ADMIN_PASSWORD_MESSAGE),
}).strict();

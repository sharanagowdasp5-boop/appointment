import { z } from "zod";
import { objectId } from "../middleware/index.js";
import {
  HOSPITAL_DOCUMENT_TYPES,
  HOSPITAL_OWNERSHIPS,
  HOSPITAL_TYPES,
  HOSPITAL_VERIFICATION_STATUSES,
  HOSPITAL_WEEKLY_HOLIDAYS,
} from "../constants/hospitals.js";

const appointmentStatuses = ["pending", "confirmed", "checked-in", "in-consultation", "completed", "rejected", "cancelled", "no-show"];

export const timeZoneSchema = z.string().max(80).refine((value) => {
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}, "Enter a valid IANA time zone.");
export const socialUrlSchema = z.string().max(300).url().refine((value) => value.startsWith("https://"), "Social links must use HTTPS.").or(z.literal(""));
export const websiteUrlSchema = z.string().max(300).url().refine((value) => /^https?:\/\//i.test(value), "Website URL must start with http:// or https://.").or(z.literal(""));
export const optionalEmailSchema = z.string().email().max(254).transform((value) => value.toLowerCase().trim()).or(z.literal(""));
export const socialLinksSchema = z.object({
  facebook: socialUrlSchema.optional(),
  instagram: socialUrlSchema.optional(),
  youtube: socialUrlSchema.optional(),
  linkedin: socialUrlSchema.optional(),
  x: socialUrlSchema.optional(),
}).strict();

export const hospitalAddressSchema = z.object({
  line1: z.string().trim().max(200).optional(),
  line2: z.string().trim().max(200).optional(),
  landmark: z.string().trim().max(160).optional(),
  city: z.string().trim().max(80).optional(),
  district: z.string().trim().max(80).optional(),
  region: z.string().trim().max(80).optional(),
  state: z.string().trim().max(80).optional(),
  postalCode: z.string().trim().max(20).optional(),
  pinCode: z.string().trim().max(20).optional(),
  country: z.string().trim().max(80).optional(),
  googleMapsLocation: z.string().trim().max(500).optional(),
}).strict();

export const hospitalLocationSchema = z.object({
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
}).strict().refine(
  (value) => (value.latitude === undefined) === (value.longitude === undefined),
  "Enter both latitude and longitude.",
);

export const hospitalContactSchema = z.object({
  officialPhone: z.string().trim().max(30).optional(),
  alternativePhone: z.string().trim().max(30).optional(),
  officialEmail: optionalEmailSchema.optional(),
  websiteUrl: websiteUrlSchema.optional(),
  emergencyContactNumber: z.string().trim().max(30).optional(),
  faxNumber: z.string().trim().max(30).optional(),
}).strict();

const nonNegativeInt = z.coerce.number().int().min(0).max(100000);
export const hospitalCapacitySchema = z.object({
  totalBedCapacity: nonNegativeInt.optional(),
  generalWardBeds: nonNegativeInt.optional(),
  privateRoomBeds: nonNegativeInt.optional(),
  semiPrivateRoomBeds: nonNegativeInt.optional(),
  icuBeds: nonNegativeInt.optional(),
  emergencyBeds: nonNegativeInt.optional(),
  operationTheatres: nonNegativeInt.optional(),
  rooms: nonNegativeInt.optional(),
  departments: nonNegativeInt.optional(),
  doctors: nonNegativeInt.optional(),
}).strict();

const timeStringSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Enter time in HH:MM format.").or(z.literal(""));
export const hospitalWorkingHoursSchema = z.object({
  openingTime: timeStringSchema.optional(),
  closingTime: timeStringSchema.optional(),
  emergencyAvailability: z.boolean().optional(),
  weeklyHolidays: z.array(z.enum(HOSPITAL_WEEKLY_HOLIDAYS)).max(7).optional(),
  is24x7: z.boolean().optional(),
}).strict();

export const patientAddressSchema = z.object({
  line1: z.string().max(120).optional(),
  line2: z.string().max(120).optional(),
  city: z.string().max(80).optional(),
  region: z.string().max(80).optional(),
  postalCode: z.string().max(20).optional(),
  country: z.string().max(80).optional(),
}).strict();

export const patientDetailsSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().email().max(254).transform((value) => value.toLowerCase().trim()),
  phone: z.string().trim().min(7).max(30),
  dateOfBirth: z.coerce.date().optional(),
  gender: z.enum(["female", "male", "other", "prefer-not-to-say"]).optional(),
  address: patientAddressSchema.optional(),
});
export const createPatientSchema = patientDetailsSchema.extend({
  password: z.string().min(12).max(128),
});
export const updatePatientSchema = patientDetailsSchema.partial().refine(
  (value) => Object.keys(value).length > 0,
  "Provide at least one patient field to update.",
);
export const managementRequestSchema1 = z.object({
  name: z.string().trim().min(2).max(100),
  description: z.string().max(1000).optional(),
});

export const managementRequestSchema2 = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  description: z.string().max(1000).optional(),
  isActive: z.boolean().optional(),
});

const currentYear = new Date().getUTCFullYear() + 1;
const hospitalBasePayload = {
  name: z.string().trim().min(2).max(120).optional(),
  hospitalName: z.string().trim().min(2).max(120).optional(),
  shortName: z.string().trim().max(60).optional(),
  hospitalType: z.enum(HOSPITAL_TYPES).optional(),
  ownership: z.enum(HOSPITAL_OWNERSHIPS).optional(),
  registrationNumber: z.string().trim().max(80).optional(),
  establishedYear: z.coerce.number().int().min(1800).max(currentYear).optional().nullable(),
  facilities: z.array(z.string().trim().min(1).max(100)).max(40).optional(),
  services: z.array(z.string().trim().min(1).max(100)).max(40).optional(),
  description: z.string().max(3000).optional(),
  phone: z.string().trim().max(30).optional(),
  emergencyPhone: z.string().trim().max(30).optional(),
  hasEmergencyDepartment: z.boolean().optional(),
  email: optionalEmailSchema.optional(),
  workingHours: z.string().max(200).optional(),
  workingHoursSchedule: hospitalWorkingHoursSchema.optional(),
  socialLinks: socialLinksSchema.optional(),
  contactDetailsVerified: z.boolean().optional(),
  timeZone: timeZoneSchema.optional(),
  address: hospitalAddressSchema.optional(),
  contact: hospitalContactSchema.optional(),
  capacity: hospitalCapacitySchema.optional(),
  location: hospitalLocationSchema.optional(),
  verificationStatus: z.enum(["draft", "pending_verification"]).optional(),
};

export const managementRequestSchema3 = z.object(hospitalBasePayload).superRefine((value, context) => {
  if (!value.name && !value.hospitalName) {
    context.addIssue({ code: "custom", path: ["hospitalName"], message: "Hospital full name is required." });
  }
});

export const managementRequestSchema4 = z.object({
  ...hospitalBasePayload,
  isActive: z.boolean().optional(),
});

export const hospitalListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(100000).optional(),
  pageSize: z.coerce.number().int().min(1).max(100).optional(),
  search: z.string().trim().max(100).optional(),
  ownership: z.enum([...HOSPITAL_OWNERSHIPS, "all"]).optional(),
  hospitalType: z.enum([...HOSPITAL_TYPES, "all"]).optional(),
  status: z.enum(["active", "inactive", "all"]).optional(),
  verification: z.enum(["verified", "unverified", "all"]).optional(),
  verificationStatus: z.enum([...HOSPITAL_VERIFICATION_STATUSES, "all"]).optional(),
  sortBy: z.enum(["name", "createdAt", "updatedAt", "ownership", "verificationStatus"]).optional(),
  sortOrder: z.enum(["asc", "desc"]).optional(),
}).strict();

export const hospitalDecisionSchema = z.object({
  reason: z.string().trim().max(1000).optional(),
}).strict();

export const hospitalDocumentUploadSchema = z.object({
  docType: z.enum(HOSPITAL_DOCUMENT_TYPES),
  title: z.string().trim().max(160).optional(),
});

export const inviteHospitalAdminSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().email().max(254).transform((value) => value.toLowerCase().trim()),
  phone: z.string().trim().min(7).max(30).optional(),
}).strict();

export const managementRequestSchema5 = z.object({
  name: z.string().trim().min(2).max(100),
  departmentCode: z.string().trim().max(30).optional(),
  description: z.string().max(1000).optional(),
  specialties: z.array(z.string().trim().min(1).max(100)).optional(),
  status: z.enum(["active", "inactive"]).optional(),
  assignedDoctors: z.array(objectId).refine((ids) => new Set(ids).size === ids.length, "A doctor can only be selected once.").optional(),
  hospital: z.string().regex(/^[a-f\d]{24}$/i),
}).strict();

export const managementRequestSchema6 = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  departmentCode: z.string().trim().max(30).optional(),
  description: z.string().max(1000).optional(),
  specialties: z.array(z.string().trim().min(1).max(100)).optional(),
  status: z.enum(["active", "inactive"]).optional(),
  assignedDoctors: z.array(objectId).refine((ids) => new Set(ids).size === ids.length, "A doctor can only be selected once.").optional(),
  isActive: z.boolean().optional(),
}).strict().refine((value) => Object.keys(value).length > 0, "Provide at least one department field to update.");

export const managementRequestSchema7 = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().email().max(254).transform((value) => value.toLowerCase().trim()),
  phone: z.string().trim().min(7).max(30).optional(),
  password: z.string().min(12).max(128),
  hospitalId: objectId,
}).strict();

export const managementRequestSchema8 = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().email().max(254).transform((value) => value.toLowerCase().trim()),
  phone: z.string().trim().min(7).max(30).optional(),
  password: z.string().min(12).max(128),
  hospitalId: objectId,
}).strict();

export const managementRequestSchema9 = z.object({
  hospitalId: objectId,
}).strict();

export const managementRequestSchema10 = z.object({ isActive: z.boolean() });

export const managementRequestSchema11 = z.object({
  status: z.enum(appointmentStatuses),
  reason: z.string().trim().min(2).max(500).optional(),
});

export const managementRequestSchema12 = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
  }, "Enter a valid calendar date."),
  slot: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
});

export const managementRequestSchema13 = z.object({
  name: z.string().trim().min(2).max(80),
  speciality: z.string().trim().min(2).max(100),
  specialties: z.array(z.string().trim().min(1).max(100)).optional(),
  degree: z.string().max(120).optional(),
  experience: z.string().max(80).optional(),
  phone: z.string().trim().min(7).max(30).optional(),
  licenseNumber: z.string().trim().min(3).max(80).optional(),
  about: z.string().max(2000).optional(),
  image: z.string().url().max(500).optional(),
  fees: z.number().min(0).max(100000),
  consultationFee: z.number().min(0).max(100000).optional(),
  availability: z.record(z.string(), z.any()).optional(),
  hospital: z.string().regex(/^[a-f\d]{24}$/i),
  department: z.string().regex(/^[a-f\d]{24}$/i).optional(),
  email: z.string().email().optional(),
  password: z.string().min(12).max(128).optional(),
});

export const managementRequestSchema14 = z.object({
  status: z.enum(["approved", "rejected"]),
});

export const managementRequestSchema15 = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  speciality: z.string().trim().min(2).max(100).optional(),
  specialties: z.array(z.string().trim().min(1).max(100)).optional(),
  degree: z.string().max(120).optional(),
  experience: z.string().max(80).optional(),
  phone: z.string().trim().min(7).max(30).optional(),
  licenseNumber: z.string().trim().min(3).max(80).optional(),
  about: z.string().max(2000).optional(),
  image: z.string().url().max(500).optional(),
  fees: z.number().min(0).max(100000).optional(),
  consultationFee: z.number().min(0).max(100000).optional(),
  availability: z.record(z.string(), z.any()).optional(),
  hospital: z.string().regex(/^[a-f\d]{24}$/i).optional(),
  department: z.string().regex(/^[a-f\d]{24}$/i).optional(),
  isActive: z.boolean().optional(),
});

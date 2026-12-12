import { z } from "zod";
import { ADMISSION_BED_TYPES, ADMISSION_STATUSES, ROOM_TYPES } from "../constants/admissions.js";
import { objectId } from "../middleware/index.js";

const roomType = z.enum(ROOM_TYPES);
const bedType = z.enum(ADMISSION_BED_TYPES);
const facilityList = z.array(z.string().trim().min(1).max(100)).max(30);

export const hospitalSearchSchema = z.object({
  q: z.string().trim().max(100).optional(),
  city: z.string().trim().max(80).optional(),
  specialty: z.string().trim().max(100).optional(),
  ownership: z.enum(["government", "private"]).optional(),
  type: z.enum(["general", "multispecialty", "specialty", "clinic", "maternity", "pediatric"]).optional(),
  page: z.coerce.number().int().min(1).max(100000).optional(),
  pageSize: z.coerce.number().int().min(1).max(50).optional(),
  sortOrder: z.enum(["asc", "desc"]).optional(),
}).strict();

export const roomListSchema = z.object({
  hospital: objectId.optional(),
  roomType: roomType.optional(),
}).strict();

export const createRoomSchema = z.object({
  hospital: objectId,
  roomNumber: z.string().trim().min(1).max(40),
  roomType,
  floor: z.string().trim().min(1).max(40),
  facilities: facilityList.default([]),
  pricePerDay: z.number().min(0).max(1000000),
  hasAC: z.boolean().default(false),
  status: z.enum(["active", "maintenance", "inactive"]).default("active"),
}).strict();

export const updateRoomSchema = createRoomSchema.omit({ hospital: true }).partial().refine(
  (value) => Object.keys(value).length > 0,
  "Provide at least one room field to update.",
);

export const createAdmissionBookingSchema = z.object({
  hospital: objectId,
  roomType,
  bedType,
  requestedAdmissionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter an admission date."),
  estimatedDischargeDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  admissionReason: z.string().trim().min(5).max(1000),
  patientName: z.string().trim().min(2).max(80).optional(),
  patientPhone: z.string().trim().min(7).max(30).optional(),
}).strict().refine(
  (value) => !value.estimatedDischargeDate || value.estimatedDischargeDate > value.requestedAdmissionDate,
  { message: "Estimated discharge must be after the admission date.", path: ["estimatedDischargeDate"] },
).refine(
  (value) => ({
    general_ward: "general",
    semi_private: "semi_private",
    private_room: "private",
    deluxe_room: "private",
    icu_room: "icu",
    maternity_room: "maternity",
    pediatric_room: "pediatric",
  })[value.roomType] === value.bedType,
  { message: "Select a bed category that matches the selected room category.", path: ["bedType"] },
);

export const bookingStatusSchema = z.object({
  status: z.enum(["under_review", "rejected"]),
  note: z.string().trim().max(500).optional(),
}).strict();

export const bookingListSchema = z.object({
  hospital: objectId.optional(),
  status: z.enum(ADMISSION_STATUSES).optional(),
}).strict();

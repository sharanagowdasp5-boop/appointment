import { z } from "zod";
import { isE164PhoneNumber } from "../services/whatsapp.js";

export const daySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}, "Enter a valid calendar date.");
export const bookingSchema = z.object({
  doctorId: z.string().regex(/^[a-f\d]{24}$/i),
  scheduleId: z.string().regex(/^[a-f\d]{24}$/i).optional(),
  date: daySchema,
  slot: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  visitType: z.enum(["in-person", "online"]).optional(),
  reasonForVisit: z.string().trim().max(1000).optional(),
  paymentMethod: z.enum(["razorpay", "cash-at-hospital"]),
  patientDetails: z.object({
    fullName: z.string().trim().min(2).max(80),
    phone: z.string().trim().min(7).max(30),
    whatsappConsent: z.boolean().default(false),
    email: z.string().email().max(254).transform((value) => value.toLowerCase().trim()),
    age: z.number().int().min(1).max(120),
    addressType: z.enum(["home", "work", "other"]),
    address: z.object({
      houseNumber: z.string().trim().min(1).max(80),
      street: z.string().trim().min(2).max(120),
      locality: z.string().trim().min(2).max(100),
      city: z.string().trim().min(2).max(80),
      state: z.string().trim().min(2).max(80),
      postalCode: z.string().trim().min(3).max(20),
      country: z.string().trim().min(2).max(80),
      landmark: z.string().trim().max(120).optional(),
    }).strict(),
    location: z.object({
      latitude: z.number().min(-90).max(90),
      longitude: z.number().min(-180).max(180),
    }).strict().optional(),
    locationConsent: z.boolean(),
  }).strict().refine(
    (value) => !value.location || value.locationConsent,
    "Location can only be shared when you give consent.",
  ).refine(
    (value) => !value.whatsappConsent || isE164PhoneNumber(value.phone),
    { message: "Enter the WhatsApp number in international format, for example +919876543210.", path: ["phone"] },
  ),
});
export const cancellationSchema = z.object({
  reason: z.string().trim().min(2).max(500).optional(),
}).strict().optional().transform((value) => value || {});
export const statusSchema = z.object({
  status: z.enum(["confirmed", "rejected", "checked-in", "in-consultation", "completed", "cancelled", "no-show"]),
  reason: z.string().trim().min(2).max(500).optional(),
}).strict();
export const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(100),
  status: z.enum(["pending", "confirmed", "checked-in", "in-consultation", "rejected", "completed", "cancelled", "no-show"]).optional(),
  from: daySchema.optional(),
  to: daySchema.optional(),
  search: z.string().trim().max(100).optional(),
  patientId: z.string().regex(/^[a-f\d]{24}$/i).optional(),
}).strict().refine((value) => !value.from || !value.to || value.from <= value.to, "The end date must be on or after the start date.");
export const followUpSchema = z.object({
  date: daySchema,
  slot: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  reasonForVisit: z.string().trim().max(1000).optional(),
}).strict();
export const queuePauseSchema = z.object({ isPaused: z.boolean() }).strict();
export const prioritySchema = z.object({
  priority: z.enum(["normal", "urgent", "emergency"]),
  reason: z.string().trim().min(2).max(500),
}).strict();
export const appointmentsRequestSchema1 = z.object({
  date: daySchema,
  slot: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
});

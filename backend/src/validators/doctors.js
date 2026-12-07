import { z } from "zod";

export const validDaySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}, "Enter a valid calendar date.");

export const dashboardQuerySchema = z.object({ period: z.enum(["week", "month"]).default("week") }).strict();
export const doctorsRequestSchema1 = z.object({
  latitude: z.coerce.number().min(-90).max(90),
  longitude: z.coerce.number().min(-180).max(180),
  speciality: z.string().trim().min(2).max(100).optional(),
}).strict();

export const doctorsRequestSchema2 = z.object({
  phone: z.string().trim().min(7).max(30).optional(),
  about: z.string().trim().max(2000).optional(),
  fees: z.number().min(0).max(100000).optional(),
  averageConsultationMinutes: z.number().int().min(5).max(120).optional(),
  speciality: z.string().trim().min(2).max(100).optional(),
  degree: z.string().trim().min(2).max(120).optional(),
  experience: z.string().trim().min(1).max(80).optional(),
}).strict().refine((value) => Object.keys(value).length > 0, "Provide at least one profile field to update.");

export const doctorsRequestSchema3 = z.object({
  date: validDaySchema,
  slots: z.array(z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)).max(24).optional(),
  isBlocked: z.boolean().optional(),
  blockReason: z.string().trim().max(300).optional(),
}).strict().refine((value) => value.isBlocked ? !value.slots?.length : Boolean(value.slots?.length), "Provide available times or block the date.");

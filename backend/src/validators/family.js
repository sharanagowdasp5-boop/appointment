import { z } from "zod";

export const familyRequestSchema1 = z.object({
  name: z.string().trim().min(2).max(80),
  relationship: z.string().trim().min(2).max(40),
  dateOfBirth: z.coerce.date().optional(),
  gender: z.enum(["female", "male", "other", "prefer-not-to-say"]).optional(),
  phone: z.string().trim().max(30).optional(),
}).strict();

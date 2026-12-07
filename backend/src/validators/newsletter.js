import { z } from "zod";

export const subscriptionSchema = z.object({
  email: z.string().email().max(254).transform((value) => value.toLowerCase().trim()),
  consent: z.literal(true),
}).strict();
export const emailSchema = z.object({
  email: z.string().email().max(254).transform((value) => value.toLowerCase().trim()),
}).strict();

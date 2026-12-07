import { z } from "zod";
import { objectId } from "../middleware/index.js";

export const emergencyRequestSchema1 = z.object({
  latitude: z.coerce.number().min(-90).max(90).optional(),
  longitude: z.coerce.number().min(-180).max(180).optional(),
}).optional();

export const emergencyRequestSchema2 = z.object({
  type: z.enum(["sos", "ambulance", "emergency-department"]),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  hospitalId: z.string().regex(/^[a-f\d]{24}$/i).optional(),
  patientName: z.string().trim().max(80).optional(),
  phone: z.string().trim().max(30).optional(),
  note: z.string().trim().max(500).optional(),
}).strict();

export const emergencyRequestSchema3 = z.object({
  id: objectId,
});

export const emergencyRequestSchema4 = z.object({
  status: z.enum(["acknowledged", "in-progress", "closed"]),
});

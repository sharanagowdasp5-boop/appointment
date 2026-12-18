import { z } from "zod";
import { BED_EDITABLE_STATUSES, BED_STATUSES, BED_TYPES } from "../constants/bed-management.js";
import { objectId } from "../middleware/index.js";

const bedType = z.enum(BED_TYPES);
const bedStatus = z.enum(BED_EDITABLE_STATUSES);

export const bedListQuerySchema = z.object({
  hospital: objectId.optional(),
  department: objectId.optional(),
  ward: z.string().trim().max(80).optional(),
  floor: z.string().trim().max(40).optional(),
  bedType: bedType.optional(),
  status: z.enum(BED_STATUSES).optional(),
  search: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
}).strict();

export const createBedSchema = z.object({
  hospital: objectId,
  room: objectId.optional(),
  department: objectId.optional(),
  bedNumber: z.string().trim().min(1).max(40),
  ward: z.string().trim().min(1).max(80),
  floor: z.string().trim().min(1).max(40),
  bedType,
  status: bedStatus.default("available"),
}).strict();

export const updateBedSchema = createBedSchema.omit({ hospital: true }).extend({ room: objectId.nullable().optional() }).partial().refine(
  (value) => Object.keys(value).length > 0,
  "Provide at least one bed field to update.",
);

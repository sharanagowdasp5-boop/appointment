import { z } from "zod";

export const coordinatesSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
}).strict();
export const addressSchema = z.object({
  fullName: z.string().trim().min(2).max(80),
  phone: z.string().trim().min(7).max(30),
  addressType: z.enum(["home", "work", "other"]),
  houseNumber: z.string().trim().min(1).max(80),
  street: z.string().trim().min(2).max(120),
  locality: z.string().trim().min(2).max(100),
  city: z.string().trim().min(2).max(80),
  state: z.string().trim().min(2).max(80),
  postalCode: z.string().trim().min(3).max(20),
  country: z.string().trim().min(2).max(80),
  landmark: z.string().trim().max(120).optional(),
  location: z.union([coordinatesSchema, z.null()]).optional(),
  isDefault: z.boolean().optional(),
}).strict();
export const updateAddressSchema = addressSchema.partial().refine(
  (value) => Object.keys(value).length > 0,
  "Provide at least one address field to update.",
);

import { Router } from "express";
import { z } from "zod";
import { AppError, asyncHandler, objectId, requireAuth, requirePatient, validate } from "../middleware.js";

const router = Router();
const coordinatesSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
}).strict();
const addressSchema = z.object({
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

router.use(requireAuth, requirePatient);

router.get("/me/addresses", asyncHandler(async (request, response) => {
  const patient = request.patient;
  const legacyAddress = patient.address?.line1 && patient.address?.city
    ? [{
      _id: "legacy",
      fullName: request.user.name,
      phone: patient.phone || request.user.phone || "",
      addressType: "home",
      houseNumber: patient.address.line1,
      street: patient.address.line2 || patient.address.line1,
      locality: patient.address.line2 || patient.address.city,
      city: patient.address.city,
      state: patient.address.region || "",
      postalCode: patient.address.postalCode || "",
      country: patient.address.country || "",
      isDefault: true,
    }]
    : [];
  return response.json({
    profile: { name: request.user.name, email: request.user.email, phone: patient.phone || request.user.phone || "", age: patient.age },
    addresses: patient.addresses?.length ? patient.addresses : legacyAddress,
  });
}));

router.post("/me/addresses", validate(addressSchema), asyncHandler(async (request, response) => {
  const patient = request.patient;
  if ((patient.addresses?.length || 0) >= 10) throw new AppError(400, "You can save up to 10 addresses.");
  const makeDefault = request.body.isDefault ?? !patient.addresses?.length;
  if (makeDefault) patient.addresses.forEach((address) => { address.isDefault = false; });
  patient.addresses.push({ ...request.body, isDefault: makeDefault });
  await patient.save();
  return response.status(201).json({ addresses: patient.addresses });
}));

router.patch("/me/addresses/:addressId", validate(addressSchema.partial().refine(
  (value) => Object.keys(value).length > 0,
  "Provide at least one address field to update.",
)), asyncHandler(async (request, response) => {
  const id = objectId.safeParse(request.params.addressId);
  if (!id.success) throw new AppError(400, "A valid address ID is required.");
  const patient = request.patient;
  const address = patient.addresses.id(id.data);
  if (!address) throw new AppError(404, "Saved address was not found.");
  if (request.body.isDefault) patient.addresses.forEach((item) => { item.isDefault = false; });
  address.set(request.body);
  await patient.save();
  return response.json({ addresses: patient.addresses });
}));

router.delete("/me/addresses/:addressId", asyncHandler(async (request, response) => {
  const id = objectId.safeParse(request.params.addressId);
  if (!id.success) throw new AppError(400, "A valid address ID is required.");
  const patient = request.patient;
  const address = patient.addresses.id(id.data);
  if (!address) throw new AppError(404, "Saved address was not found.");
  const wasDefault = address.isDefault;
  patient.addresses.pull(id.data);
  if (wasDefault && patient.addresses.length) patient.addresses[0].isDefault = true;
  await patient.save();
  return response.json({ addresses: patient.addresses });
}));

export default router;

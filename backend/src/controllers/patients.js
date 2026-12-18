import { AppError, asyncHandler, objectId, requireAuth, requirePatient, validate } from "../middleware/index.js";



export async function patientsHandler1(request, response) {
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
}

export async function patientsHandler2(request, response) {
  const patient = request.patient;
  if ((patient.addresses?.length || 0) >= 10) throw new AppError(400, "You can save up to 10 addresses.");
  const makeDefault = request.body.isDefault ?? !patient.addresses?.length;
  if (makeDefault) patient.addresses.forEach((address) => { address.isDefault = false; });
  patient.addresses.push({ ...request.body, isDefault: makeDefault });
  await patient.save();
  return response.status(201).json({ addresses: patient.addresses });
}

export async function patientsHandler3(request, response) {
  const id = objectId.safeParse(request.params.addressId);
  if (!id.success) throw new AppError(400, "A valid address ID is required.");
  const patient = request.patient;
  const address = patient.addresses.id(id.data);
  if (!address) throw new AppError(404, "Saved address was not found.");
  if (request.body.isDefault) patient.addresses.forEach((item) => { item.isDefault = false; });
  address.set(request.body);
  await patient.save();
  return response.json({ addresses: patient.addresses });
}

export async function patientsHandler4(request, response) {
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
}

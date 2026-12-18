import { FamilyMember } from "../models/index.js";
import { AppError, asyncHandler, requireAuth, requirePatient, validate } from "../middleware/index.js";



export async function familyHandler1(request, response) {
  const members = await FamilyMember.find({ patient: request.patient._id }).sort({ name: 1 });
  return response.json({ members });
}

export async function familyHandler2(request, response) {
  const member = await FamilyMember.create({ ...request.body, patient: request.patient._id });
  return response.status(201).json({ member });
}

export async function familyHandler3(request, response) {
  const member = await FamilyMember.findOneAndDelete({ _id: request.params.id, patient: request.patient._id });
  if (!member) throw new AppError(404, "Family member was not found.");
  return response.status(204).send();
}

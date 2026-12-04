import { Router } from "express";
import { z } from "zod";
import { FamilyMember } from "../models.js";
import { AppError, asyncHandler, requireAuth, requirePatient, validate } from "../middleware.js";

const router = Router();
router.use(requireAuth, requirePatient);

router.get("/", asyncHandler(async (request, response) => {
  const members = await FamilyMember.find({ patient: request.patient._id }).sort({ name: 1 });
  return response.json({ members });
}));

router.post("/", validate(z.object({
  name: z.string().trim().min(2).max(80),
  relationship: z.string().trim().min(2).max(40),
  dateOfBirth: z.coerce.date().optional(),
  gender: z.enum(["female", "male", "other", "prefer-not-to-say"]).optional(),
  phone: z.string().trim().max(30).optional(),
}).strict()), asyncHandler(async (request, response) => {
  const member = await FamilyMember.create({ ...request.body, patient: request.patient._id });
  return response.status(201).json({ member });
}));

router.delete("/:id", asyncHandler(async (request, response) => {
  const member = await FamilyMember.findOneAndDelete({ _id: request.params.id, patient: request.patient._id });
  if (!member) throw new AppError(404, "Family member was not found.");
  return response.status(204).send();
}));

export default router;

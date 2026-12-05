import { Router } from "express";
import { z } from "zod";
import { Ambulance, EmergencyRequest, Hospital } from "../models.js";
import { AppError, asyncHandler, authorize, requireAuth, validate } from "../middleware.js";

const router = Router();

router.get("/hospitals", validate(z.object({
  latitude: z.coerce.number().min(-90).max(90).optional(),
  longitude: z.coerce.number().min(-180).max(180).optional(),
}).optional(), "query"), asyncHandler(async (request, response) => {
  const hospitals = await Hospital.find({
    isActive: true,
    hasEmergencyDepartment: true,
  }).sort({ name: 1 }).select("name address phone emergencyPhone workingHours location contactDetailsVerified").lean();
  for (const hospital of hospitals) {
    if (hospital.contactDetailsVerified) continue;
    delete hospital.address;
    delete hospital.phone;
    delete hospital.emergencyPhone;
    delete hospital.workingHours;
  }
  return response.json({ hospitals });
}));

router.use(requireAuth);

router.post("/requests", validate(z.object({
  type: z.enum(["sos", "ambulance", "emergency-department"]),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  hospitalId: z.string().regex(/^[a-f\d]{24}$/i).optional(),
  patientName: z.string().trim().max(80).optional(),
  phone: z.string().trim().max(30).optional(),
  note: z.string().trim().max(500).optional(),
}).strict()), asyncHandler(async (request, response) => {
  const requestRecord = await EmergencyRequest.create({
    requester: request.user._id,
    hospital: request.body.hospitalId,
    type: request.body.type,
    location: { latitude: request.body.latitude, longitude: request.body.longitude },
    patientName: request.body.patientName,
    phone: request.body.phone,
    note: request.body.note,
  });
  response.app.locals.io?.to("staff").emit("emergency:new", {
    id: requestRecord._id,
    type: requestRecord.type,
    status: requestRecord.status,
  });
  return response.status(201).json({ emergencyRequest: requestRecord });
}));

router.get("/requests/me", asyncHandler(async (request, response) => {
  const requests = await EmergencyRequest.find({ requester: request.user._id }).sort({ createdAt: -1 }).limit(50);
  return response.json({ requests });
}));

router.get("/requests", authorize("staff_admin", "admin", "super_admin", "hospital_admin", "receptionist"), asyncHandler(async (_request, response) => {
  return response.json({ requests: await EmergencyRequest.find().sort({ createdAt: -1 }).limit(100).populate("requester", "name phone") });
}));

router.patch("/requests/:id/status", authorize("staff_admin", "admin", "super_admin", "hospital_admin", "receptionist"), validate(z.object({
  status: z.enum(["acknowledged", "in-progress", "closed"]),
})), asyncHandler(async (request, response) => {
  const emergencyRequest = await EmergencyRequest.findByIdAndUpdate(request.params.id, { status: request.body.status }, { new: true });
  if (!emergencyRequest) throw new AppError(404, "Emergency request was not found.");
  response.app.locals.io?.to(emergencyRequest.requester.toString()).emit("emergency:update", { id: emergencyRequest._id, status: emergencyRequest.status });
  return response.json({ emergencyRequest });
}));

router.get("/ambulances", asyncHandler(async (request, response) => {
  const ambulances = await Ambulance.find({ status: { $in: ["available", "en-route", "requested"] } }).populate("hospital", "name address");
  return response.json({ ambulances });
}));

export default router;

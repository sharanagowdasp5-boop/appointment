import { Ambulance, AuditLog, EmergencyRequest, Hospital } from "../models/index.js";
import { AppError, asyncHandler, authorize, objectId, requireAuth, validate } from "../middleware/index.js";
import { canTransitionEmergencyStatus } from "../services/emergency-workflow.js";



export async function emergencyHandler1(request, response) {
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
}

export async function emergencyHandler2(request, response) {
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
}

export async function emergencyHandler3(request, response) {
  const requests = await EmergencyRequest.find({ requester: request.user._id }).sort({ createdAt: -1 }).limit(50);
  return response.json({ requests });
}

export async function emergencyHandler4(_request, response) {
  return response.json({
    requests: await EmergencyRequest.find()
      .sort({ createdAt: -1 })
      .limit(100)
      .populate("requester", "name phone")
      .populate("hospital", "name"),
  });
}

export async function emergencyHandler5(request, response) {
  const existingRequest = await EmergencyRequest.findById(request.params.id).select("status");
  if (!existingRequest) throw new AppError(404, "Emergency request was not found.");
  if (!canTransitionEmergencyStatus(existingRequest.status, request.body.status)) {
    throw new AppError(409, `An emergency request cannot move from ${existingRequest.status} to ${request.body.status}.`);
  }
  const previousStatus = existingRequest.status;
  const emergencyRequest = await EmergencyRequest.findOneAndUpdate(
    { _id: request.params.id, status: previousStatus },
    { $set: { status: request.body.status } },
    { new: true },
  );
  if (!emergencyRequest) throw new AppError(409, "This emergency request was updated by another staff member. Refresh and try again.");
  await AuditLog.create({
    actor: request.user._id,
    action: "emergency_request.status_updated",
    resourceType: "EmergencyRequest",
    resourceId: emergencyRequest._id,
    metadata: { from: previousStatus, to: emergencyRequest.status },
  });
  response.app.locals.io?.to(emergencyRequest.requester.toString()).emit("emergency:update", { id: emergencyRequest._id, status: emergencyRequest.status });
  response.app.locals.io?.to("staff").emit("emergency:update", { id: emergencyRequest._id, status: emergencyRequest.status });
  return response.json({ emergencyRequest });
}

export async function emergencyHandler6(request, response) {
  const ambulances = await Ambulance.find({ status: { $in: ["available", "en-route", "requested"] } }).populate("hospital", "name address");
  return response.json({ ambulances });
}

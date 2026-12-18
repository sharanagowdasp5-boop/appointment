import { Router } from "express";
import { z } from "zod";
import {
  AuditLog,
  Department,
  Doctor,
  Nurse,
  NURSE_AVAILABILITY_STATUSES,
  NURSE_REQUEST_TYPES,
  Patient,
} from "../models/index.js";
import { AppError, asyncHandler, authorize, objectId, requireAuth, validate } from "../middleware/index.js";
import { assignedHospitalId } from "../helpers/role-access.js";
import {
  acceptNurseRequest,
  assignPatientToDoctor,
  completeNurseRequest,
  createNurseRequest,
  getFullPatientChart,
  listDoctorAssignedPatients,
  listHospitalNurses,
  listNurseRequests,
  recommendDoctorsAndDepartment,
  saveStructuredPatientRecord,
} from "../services/coordination.js";

const router = Router();

const recommendSchema = z.object({
  symptoms: z.string().trim().max(1000).default(""),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD").optional(),
  preferredDepartmentId: z.string().regex(/^[a-f\d]{24}$/i).optional().or(z.literal("")),
  priority: z.enum(["normal", "urgent", "emergency"]).default("normal"),
});

const assignSchema = z.object({
  patientId: z.string().regex(/^[a-f\d]{24}$/i).optional(),
  walkInPatient: z.object({
    fullName: z.string().trim().min(2).max(80),
    phone: z.string().trim().min(7).max(30),
    email: z.string().trim().email().optional().or(z.literal("")),
    age: z.coerce.number().int().min(1).max(120).optional(),
    gender: z.enum(["female", "male", "other", "prefer-not-to-say"]).optional(),
  }).optional(),
  doctorId: objectId,
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD"),
  slot: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Slot must be HH:mm"),
  priority: z.enum(["normal", "urgent", "emergency"]).default("normal"),
  symptoms: z.string().trim().max(1000).default(""),
  assignmentMode: z.enum(["smart-recommended", "manual-staff", "emergency"]).default("smart-recommended"),
});

const createStructuredRecordSchema = z.object({
  appointmentId: z.string().regex(/^[a-f\d]{24}$/i).optional(),
  chiefComplaint: z.string().trim().max(500).default(""),
  symptoms: z.array(z.string().trim().min(1).max(120)).max(20).default([]),
  allergies: z.array(z.string().trim().min(1).max(120)).max(20).default([]),
  chronicConditions: z.array(z.string().trim().min(1).max(120)).max(20).default([]),
  bloodGroup: z.string().trim().max(10).optional(),
  medicalHistory: z.string().trim().max(5000).optional(),
  diagnosis: z.string().trim().max(500).default(""),
  consultationNotes: z.string().trim().max(10000).optional(),
  prescriptions: z.array(z.object({
    medicine: z.string().trim().min(1).max(160),
    dosage: z.string().trim().max(80).default(""),
    frequency: z.string().trim().max(80).default(""),
    duration: z.string().trim().max(80).default(""),
    instructions: z.string().trim().max(400).default(""),
  })).max(20).default([]),
});

const createNurseRequestSchema = z.object({
  patientId: z.string().regex(/^[a-f\d]{24}$/i).optional(),
  patientCode: z.string().trim().min(2).max(60).optional(),
  patientName: z.string().trim().max(120).optional(),
  appointmentId: z.string().regex(/^[a-f\d]{24}$/i).optional(),
  roomNumber: z.string().trim().min(1, "Room or bed number is required.").max(40),
  requestType: z.enum(NURSE_REQUEST_TYPES),
  priority: z.enum(["normal", "urgent", "emergency"]).default("normal"),
  notes: z.string().trim().max(500).default(""),
});

const completeNurseRequestSchema = z.object({
  completionNote: z.string().trim().max(400).default(""),
});

const nurseAvailabilitySchema = z.object({
  availabilityStatus: z.enum(NURSE_AVAILABILITY_STATUSES),
  ward: z.string().trim().max(80).optional(),
  shift: z.string().trim().max(60).optional(),
});

async function requireApprovedDoctor(user) {
  const doctor = await Doctor.findOne({ user: user._id }).populate("hospital", "name timeZone");
  if (!doctor) throw new AppError(404, "Doctor profile was not found.");
  if (doctor.approvalStatus && doctor.approvalStatus !== "approved") {
    throw new AppError(403, "Your doctor registration must be approved first.");
  }
  return doctor;
}

router.get(
  "/meta",
  requireAuth,
  authorize("receptionist", "hospital_admin", "staff_admin", "admin", "super_admin"),
  asyncHandler(async (request, response) => {
    const hospitalId = ["receptionist", "hospital_admin"].includes(request.user.role)
      ? assignedHospitalId(request.user)
      : null;

    const [departments, doctors, patients] = await Promise.all([
      Department.find({ status: "active", isActive: true, ...(hospitalId ? { hospital: hospitalId } : {}) })
        .select("name departmentCode specialties")
        .sort({ name: 1 })
        .lean(),
      Doctor.find({ isActive: true, approvalStatus: { $ne: "rejected" }, ...(hospitalId ? { hospital: hospitalId } : {}) })
        .select("name speciality department hospital fees consultationFee averageConsultationMinutes")
        .populate("department", "name")
        .sort({ name: 1 })
        .lean(),
      Patient.find({})
        .select("patientCode phone age gender allergies bloodGroup user")
        .populate("user", "name email phone")
        .sort({ updatedAt: -1 })
        .limit(60)
        .lean(),
    ]);

    return response.json({
      departments: departments.map((d) => ({ id: d._id.toString(), name: d.name, specialties: d.specialties || [] })),
      doctors: doctors.map((d) => ({
        id: d._id.toString(),
        name: d.name,
        speciality: d.speciality,
        departmentId: d.department?._id?.toString() || null,
        departmentName: d.department?.name || d.speciality,
      })),
      patients: patients.map((p) => ({
        id: p._id.toString(),
        patientCode: p.patientCode || `MB-P-${p._id.toString().slice(-6).toUpperCase()}`,
        name: p.user?.name || "Patient",
        phone: p.phone || p.user?.phone || "",
        age: p.age ?? null,
        gender: p.gender || "",
      })),
    });
  }),
);

router.post(
  "/recommend",
  requireAuth,
  authorize("receptionist", "hospital_admin", "staff_admin", "admin", "super_admin", "doctor"),
  validate(recommendSchema),
  asyncHandler(async (request, response) => {
    const hospitalId = ["receptionist", "hospital_admin", "doctor"].includes(request.user.role)
      ? assignedHospitalId(request.user)
      : null;
    const recommendation = await recommendDoctorsAndDepartment({
      hospitalId,
      symptoms: request.body.symptoms,
      dateStr: request.body.date || null,
      preferredDepartmentId: request.body.preferredDepartmentId || null,
      priority: request.body.priority,
    });
    return response.json(recommendation);
  }),
);

router.post(
  "/assign",
  requireAuth,
  authorize("receptionist", "hospital_admin", "staff_admin", "admin", "super_admin"),
  validate(assignSchema),
  asyncHandler(async (request, response) => {
    const result = await assignPatientToDoctor({
      actor: request.user,
      patientId: request.body.patientId || null,
      walkInPatient: request.body.walkInPatient || null,
      doctorId: request.body.doctorId,
      dateStr: request.body.date,
      slot: request.body.slot,
      priority: request.body.priority,
      symptoms: request.body.symptoms,
      assignmentMode: request.body.assignmentMode,
      io: request.app.locals.io,
    });
    return response.status(201).json(result);
  }),
);

router.get(
  "/doctor/patients",
  requireAuth,
  authorize("doctor"),
  asyncHandler(async (request, response) => {
    const doctor = await requireApprovedDoctor(request.user);
    const patients = await listDoctorAssignedPatients({ doctor });
    return response.json({ patients });
  }),
);

router.get(
  "/doctor/patients/:patientId/records",
  requireAuth,
  authorize("doctor"),
  asyncHandler(async (request, response) => {
    const parsedId = objectId.safeParse(request.params.patientId);
    if (!parsedId.success) throw new AppError(400, "A valid patient ID is required.");
    const doctor = await requireApprovedDoctor(request.user);
    const chart = await getFullPatientChart({
      doctor,
      user: request.user,
      patientId: parsedId.data,
    });
    return response.json(chart);
  }),
);

router.post(
  "/doctor/patients/:patientId/records",
  requireAuth,
  authorize("doctor"),
  validate(createStructuredRecordSchema),
  asyncHandler(async (request, response) => {
    const parsedId = objectId.safeParse(request.params.patientId);
    if (!parsedId.success) throw new AppError(400, "A valid patient ID is required.");
    const doctor = await requireApprovedDoctor(request.user);
    const record = await saveStructuredPatientRecord({
      doctor,
      user: request.user,
      patientId: parsedId.data,
      payload: request.body,
    });
    return response.status(201).json({ record });
  }),
);

router.get(
  "/nurses",
  requireAuth,
  authorize("doctor", "nurse", "hospital_admin", "staff_admin", "admin", "super_admin"),
  asyncHandler(async (request, response) => {
    const hospitalId = ["doctor", "nurse", "hospital_admin"].includes(request.user.role)
      ? assignedHospitalId(request.user)
      : null;
    const nurses = await listHospitalNurses({ hospitalId });
    return response.json({ nurses });
  }),
);

router.patch(
  "/nurses/availability",
  requireAuth,
  authorize("nurse"),
  validate(nurseAvailabilitySchema),
  asyncHandler(async (request, response) => {
    const nurse = await Nurse.findOneAndUpdate(
      { user: request.user._id },
      {
        $set: {
          name: request.user.name,
          hospital: request.user.hospital || null,
          availabilityStatus: request.body.availabilityStatus,
          ...(request.body.ward ? { ward: request.body.ward } : {}),
          ...(request.body.shift ? { shift: request.body.shift } : {}),
        },
      },
      { upsert: true, new: true },
    );
    await AuditLog.create({
      actor: request.user._id,
      action: "nurse.availability_updated",
      resourceType: "Nurse",
      resourceId: nurse._id,
      metadata: { availabilityStatus: nurse.availabilityStatus },
    });
    return response.json({ nurse });
  }),
);

router.get(
  "/nurse-requests",
  requireAuth,
  authorize("doctor", "nurse", "hospital_admin", "staff_admin", "admin", "super_admin"),
  asyncHandler(async (request, response) => {
    const status = String(request.query.status || "all");
    const requests = await listNurseRequests({ user: request.user, status });
    return response.json({ requests });
  }),
);

router.post(
  "/nurse-requests",
  requireAuth,
  authorize("doctor"),
  validate(createNurseRequestSchema),
  asyncHandler(async (request, response) => {
    const doctor = await requireApprovedDoctor(request.user);
    const created = await createNurseRequest({
      doctor,
      user: request.user,
      payload: request.body,
      io: request.app.locals.io,
    });
    return response.status(201).json({ request: created });
  }),
);

router.patch(
  "/nurse-requests/:id/accept",
  requireAuth,
  authorize("nurse", "hospital_admin", "staff_admin", "admin"),
  asyncHandler(async (request, response) => {
    const parsedId = objectId.safeParse(request.params.id);
    if (!parsedId.success) throw new AppError(400, "A valid nurse request ID is required.");
    const updated = await acceptNurseRequest({
      requestId: parsedId.data,
      user: request.user,
      io: request.app.locals.io,
    });
    return response.json({ request: updated });
  }),
);

router.patch(
  "/nurse-requests/:id/complete",
  requireAuth,
  authorize("nurse", "hospital_admin", "staff_admin", "admin"),
  validate(completeNurseRequestSchema),
  asyncHandler(async (request, response) => {
    const parsedId = objectId.safeParse(request.params.id);
    if (!parsedId.success) throw new AppError(400, "A valid nurse request ID is required.");
    const updated = await completeNurseRequest({
      requestId: parsedId.data,
      user: request.user,
      completionNote: request.body.completionNote,
      io: request.app.locals.io,
    });
    return response.json({ request: updated });
  }),
);

export default router;

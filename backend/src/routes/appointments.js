import { Router } from "express";
import { z } from "zod";
import { Appointment, AuditLog, Doctor, DoctorAvailability, MedicalAccessLog, Notification, Patient, Payment, User } from "../models.js";
import { AppError, asyncHandler, authorize, objectId, requireAuth, requirePatient, validate } from "../middleware.js";
import { hospitalClock, isPastSlot } from "../time.js";
import { publishAppointmentUpdate } from "../appointment-events.js";
import { cancelUnpaidAppointmentPayments } from "../payment-events.js";
import { appointmentTransitions, rescheduleHistory, transitionUpdate } from "../appointment-workflow.js";
import { activeQueueStatuses, allocateQueueToken, claimQueueForConsultation, findNextCallableAppointment, getQueueSnapshot, notifyQueueApproachingPatients, publishClinicQueueUpdate, releaseQueueConsultation, setQueuePaused } from "../clinic-queue.js";

const router = Router();
const atMidnightUtc = (value) => new Date(`${value}T00:00:00.000Z`);
const daySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}, "Enter a valid calendar date.");
const bookingSchema = z.object({
  doctorId: z.string().regex(/^[a-f\d]{24}$/i),
  date: daySchema,
  slot: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  visitType: z.enum(["in-person", "online"]).optional(),
  reasonForVisit: z.string().trim().max(1000).optional(),
  paymentMethod: z.enum(["razorpay", "cash-at-hospital"]),
  patientDetails: z.object({
    fullName: z.string().trim().min(2).max(80),
    phone: z.string().trim().min(7).max(30),
    email: z.string().email().max(254).transform((value) => value.toLowerCase().trim()),
    age: z.number().int().min(1).max(120),
    addressType: z.enum(["home", "work", "other"]),
    address: z.object({
      houseNumber: z.string().trim().min(1).max(80),
      street: z.string().trim().min(2).max(120),
      locality: z.string().trim().min(2).max(100),
      city: z.string().trim().min(2).max(80),
      state: z.string().trim().min(2).max(80),
      postalCode: z.string().trim().min(3).max(20),
      country: z.string().trim().min(2).max(80),
      landmark: z.string().trim().max(120).optional(),
    }).strict(),
    location: z.object({
      latitude: z.number().min(-90).max(90),
      longitude: z.number().min(-180).max(180),
    }).strict().optional(),
    locationConsent: z.boolean(),
  }).strict().refine(
    (value) => !value.location || value.locationConsent,
    "Location can only be shared when you give consent.",
  ),
});
const cancellationSchema = z.object({
  reason: z.string().trim().min(2).max(500).optional(),
}).strict().optional().transform((value) => value || {});
const statusSchema = z.object({
  status: z.enum(["confirmed", "rejected", "checked-in", "in-consultation", "completed", "cancelled", "no-show"]),
  reason: z.string().trim().min(2).max(500).optional(),
}).strict();
const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(100),
  status: z.enum(["pending", "confirmed", "checked-in", "in-consultation", "rejected", "completed", "cancelled", "no-show"]).optional(),
  from: daySchema.optional(),
  to: daySchema.optional(),
  search: z.string().trim().max(100).optional(),
  patientId: z.string().regex(/^[a-f\d]{24}$/i).optional(),
}).strict().refine((value) => !value.from || !value.to || value.from <= value.to, "The end date must be on or after the start date.");
const followUpSchema = z.object({
  date: daySchema,
  slot: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  reasonForVisit: z.string().trim().max(1000).optional(),
}).strict();
const queuePauseSchema = z.object({ isPaused: z.boolean() }).strict();
const prioritySchema = z.object({
  priority: z.enum(["normal", "urgent", "emergency"]),
  reason: z.string().trim().min(2).max(500),
}).strict();
const populateAppointment = [
  { path: "doctor", select: "name speciality image fees hospital department", populate: [{ path: "hospital", select: "name timeZone" }, { path: "department", select: "name" }] },
  { path: "patient", select: "user phone age gender", populate: { path: "user", select: "name email phone" } },
  { path: "hospital", select: "name" },
  { path: "department", select: "name" },
];

async function doctorProfile(request, populateHospital = false) {
  let query = Doctor.findOne({ user: request.user._id });
  if (populateHospital) query = query.populate("hospital", "timeZone");
  const doctor = await query;
  if (!doctor) throw new AppError(404, "Doctor profile was not found.");
  if (doctor.approvalStatus && doctor.approvalStatus !== "approved") throw new AppError(403, "Your doctor registration must be approved before managing appointments.");
  return doctor;
}

async function releaseSlot(doctor, date, slot, appointmentId) {
  await DoctorAvailability.updateOne(
    { doctor, date, slots: { $elemMatch: { startAt: slot, appointment: appointmentId } } },
    { $set: { "slots.$.isBooked": false, "slots.$.appointment": null } },
  );
}

async function findAlternativeSlots(doctorId, timeZone, fromDate, limit = 6) {
  const start = atMidnightUtc(fromDate);
  const end = new Date(start.valueOf() + 7 * 86400000);
  const days = await DoctorAvailability.find({
    doctor: doctorId,
    isBlocked: { $ne: true },
    date: { $gte: start, $lte: end },
    "slots.isBooked": false,
  }).sort({ date: 1 }).select("date slots.startAt slots.isBooked").limit(8);
  return days.flatMap((day) => day.slots
    .filter((slot) => !slot.isBooked && !isPastSlot(day.date, slot.startAt, timeZone))
    .map((slot) => ({ date: day.date.toISOString().slice(0, 10), slot: slot.startAt })))
    .slice(0, limit);
}

router.use(requireAuth);

router.get("/me", validate(listQuerySchema, "query"), asyncHandler(async (request, response) => {
  const { page, pageSize, status, from, to, search, patientId } = request.validatedQuery;
  let filter = {};
  if (request.user.role === "patient") {
    if (!request.patient) throw new AppError(403, "A patient profile is required.");
    if (patientId) throw new AppError(403, "You can only view your own appointments.");
    filter.patient = request.patient._id;
  } else if (request.user.role === "doctor") {
    const doctor = await doctorProfile(request);
    filter.doctor = doctor._id;
  } else if (!["staff_admin", "admin", "super_admin", "hospital_admin", "receptionist"].includes(request.user.role)) {
    throw new AppError(403, "You don’t have permission to view appointments.");
  }
  if (patientId && request.user.role === "doctor") filter.patient = patientId;
  if (status) filter.status = status;
  if (from || to) {
    filter.date = {
      ...(from ? { $gte: atMidnightUtc(from) } : {}),
      ...(to ? { $lt: new Date(atMidnightUtc(to).valueOf() + 86400000) } : {}),
    };
  }
  if (search) {
    const escapedSearch = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const [matchingUsers, matchingPhones] = await Promise.all([
      User.find({ role: "patient", name: new RegExp(escapedSearch, "i") }).select("_id").limit(100),
      Patient.find({ phone: new RegExp(escapedSearch, "i") }).select("_id").limit(100),
    ]);
    const matchingPatients = matchingUsers.length
      ? await Patient.find({ user: { $in: matchingUsers.map((item) => item._id) } }).select("_id").limit(100)
      : [];
    const clauses = [{ patient: { $in: [...matchingPatients.map((item) => item._id), ...matchingPhones.map((item) => item._id)] } }];
    const exactId = objectId.safeParse(search);
    if (exactId.success) clauses.push({ _id: exactId.data });
    filter.$or = clauses;
  }
  let appointmentQuery = Appointment.find(filter).sort({ date: -1, createdAt: -1 }).skip((page - 1) * pageSize).limit(pageSize).populate(populateAppointment);
  if (request.user.role === "patient") appointmentQuery = appointmentQuery.select("+patientDetails");
  const [appointments, total] = await Promise.all([
    appointmentQuery,
    Appointment.countDocuments(filter),
  ]);
  return response.json({ appointments, page, pageSize, total, totalPages: Math.ceil(total / pageSize) });
}));

router.get("/queue/today", authorize("doctor"), asyncHandler(async (request, response) => {
  const doctor = await doctorProfile(request, true);
  const timeZone = doctor.hospital?.timeZone || "Asia/Kolkata";
  const date = atMidnightUtc(hospitalClock(timeZone).date);
  const queue = await getQueueSnapshot(doctor._id, date, doctor.averageConsultationMinutes || 15);
  await notifyQueueApproachingPatients(queue.appointments, request.app.locals.io, date, timeZone, queue.isPaused);
  return response.json({
    queue: {
      ...queue,
      nextCallableAppointmentId: !queue.isPaused && !queue.currentServing
        ? findNextCallableAppointment(queue, timeZone)?.appointmentId || null
        : null,
      appointments: queue.appointments.map(({ patientUserId, ...appointment }) => appointment),
    },
  });
}));

router.patch("/queue/today", authorize("doctor"), validate(queuePauseSchema), asyncHandler(async (request, response) => {
  const doctor = await doctorProfile(request, true);
  const date = atMidnightUtc(hospitalClock(doctor.hospital?.timeZone || "Asia/Kolkata").date);
  await setQueuePaused(doctor._id, date, request.body.isPaused);
  const queue = await publishClinicQueueUpdate(doctor._id, date, request.app.locals.io, doctor.averageConsultationMinutes || 15, doctor.hospital?.timeZone || "Asia/Kolkata");
  return response.json({
    queue: {
      ...queue,
      nextCallableAppointmentId: !queue.isPaused && !queue.currentServing
        ? findNextCallableAppointment(queue, doctor.hospital?.timeZone || "Asia/Kolkata")?.appointmentId || null
        : null,
      appointments: queue.appointments.map(({ patientUserId, ...appointment }) => appointment),
    },
  });
}));

router.post("/queue/today/call-next", authorize("doctor"), asyncHandler(async (request, response) => {
  const doctor = await doctorProfile(request, true);
  const date = atMidnightUtc(hospitalClock(doctor.hospital?.timeZone || "Asia/Kolkata").date);
  const queue = await getQueueSnapshot(doctor._id, date, doctor.averageConsultationMinutes || 15);
  if (queue.isPaused) throw new AppError(409, "Resume the clinic queue before calling the next patient.");
  if (queue.currentServing) throw new AppError(409, "Complete the current consultation before calling the next patient.");
  const timeZone = doctor.hospital?.timeZone || "Asia/Kolkata";
  const next = findNextCallableAppointment(queue, timeZone);
  if (!next) throw new AppError(409, "There are no checked-in patients ready to be called.");
  const appointment = await changeAppointmentStatus(request, next.appointmentId, "in-consultation", undefined, doctor);
  const updatedQueue = await getQueueSnapshot(doctor._id, date, doctor.averageConsultationMinutes || 15);
  return response.json({
    appointment: await Appointment.findById(appointment._id).populate(populateAppointment),
    queue: {
      ...updatedQueue,
      nextCallableAppointmentId: null,
      appointments: updatedQueue.appointments.map(({ patientUserId, ...entry }) => entry),
    },
  });
}));

router.get("/:id/queue", authorize("patient"), asyncHandler(async (request, response) => {
  if (!request.patient) throw new AppError(403, "A patient profile is required.");
  const id = objectId.safeParse(request.params.id);
  if (!id.success) throw new AppError(400, "A valid appointment ID is required.");
  const appointment = await Appointment.findOne({ _id: id.data, patient: request.patient._id });
  if (!appointment) throw new AppError(404, "Appointment was not found.");
  if (!activeQueueStatuses.includes(appointment.status)) throw new AppError(409, "Live queue tracking is available for active appointments only.");
  const doctor = await Doctor.findById(appointment.doctor).select("averageConsultationMinutes");
  const queue = await getQueueSnapshot(appointment.doctor, appointment.date, doctor?.averageConsultationMinutes || 15);
  const ownEntry = queue.appointments.find((item) => item.appointmentId === appointment._id.toString());
  if (!ownEntry) throw new AppError(404, "Queue details were not found for this appointment.");
  const { patientUserId, ...entry } = ownEntry;
  return response.json({
    queue: {
      ...entry,
      date: queue.date,
      currentServing: queue.currentServing,
      isPaused: queue.isPaused,
      averageConsultationMinutes: queue.averageConsultationMinutes,
    },
  });
}));

router.patch("/:id/priority", authorize("doctor", "staff_admin", "admin", "super_admin", "hospital_admin"), validate(prioritySchema), asyncHandler(async (request, response) => {
  const id = objectId.safeParse(request.params.id);
  if (!id.success) throw new AppError(400, "A valid appointment ID is required.");
  const filter = { _id: id.data };
  let doctor = null;
  if (request.user.role === "doctor") {
    doctor = await doctorProfile(request, true);
    filter.doctor = doctor._id;
  }
  const appointment = await Appointment.findOne({ ...filter, status: { $in: ["confirmed", "checked-in", "in-consultation"] } });
  if (!appointment) throw new AppError(404, "An active appointment was not found.");
  const updated = await Appointment.findOneAndUpdate(
    { ...filter, status: appointment.status },
    {
      $set: { priority: request.body.priority },
    },
    { new: true, runValidators: true },
  );
  if (!updated) throw new AppError(409, "This appointment changed. Refresh and try again.");
  await AuditLog.create({
    actor: request.user._id,
    action: "appointment.queue_priority_updated",
    resourceType: "Appointment",
    resourceId: updated._id,
    metadata: { priority: request.body.priority, reason: request.body.reason },
  });
  const assignedDoctor = doctor || await Doctor.findById(updated.doctor).populate("hospital", "timeZone");
  await publishAppointmentUpdate(updated, {
    io: request.app.locals.io,
    title: "Queue priority updated",
    message: `Your clinic queue priority was updated by authorized medical staff.`,
    action: "priority",
  });
  const queueDate = atMidnightUtc(updated.date.toISOString().slice(0, 10));
  await publishClinicQueueUpdate(updated.doctor, queueDate, request.app.locals.io, assignedDoctor?.averageConsultationMinutes || 15, assignedDoctor?.hospital?.timeZone || "Asia/Kolkata");
  return response.json({ appointment: await Appointment.findById(updated._id).populate(populateAppointment) });
}));

router.get("/:id/details", authorize("doctor", "staff_admin", "admin", "super_admin", "hospital_admin", "receptionist"), asyncHandler(async (request, response) => {
  const id = objectId.safeParse(request.params.id);
  if (!id.success) throw new AppError(400, "A valid appointment ID is required.");
  const filter = { _id: id.data };
  let doctor = null;
  if (request.user.role === "doctor") {
    doctor = await doctorProfile(request);
    filter.doctor = doctor._id;
  }
  const appointment = await Appointment.findOne(filter).select("+patientDetails").populate(populateAppointment);
  if (!appointment) throw new AppError(404, "Appointment was not found.");
  let patientQuery = Patient.findById(appointment.patient);
  if (doctor) patientQuery = patientQuery.select("+medicalHistory");
  const patient = await patientQuery.populate("user", "name email phone");
  if (!patient) throw new AppError(404, "Patient profile was not found.");
  const history = await Appointment.find({
    patient: patient._id,
    ...(doctor ? { doctor: doctor._id } : {}),
    _id: { $ne: appointment._id },
  }).sort({ date: -1 }).limit(20).select("date slot status reasonForVisit priority amount paymentStatus");
  if (doctor) {
    await MedicalAccessLog.create({
      actor: request.user._id,
      actorRole: request.user.role,
      patient: patient._id,
      action: "viewed",
    });
  }
  return response.json({
    appointment,
    patient: {
      id: patient._id,
      name: patient.user?.name || "Patient",
      email: patient.user?.email || "",
      phone: patient.phone || patient.user?.phone || "",
      age: patient.age,
      gender: patient.gender,
      ...(doctor ? { medicalHistory: patient.medicalHistory || "" } : {}),
    },
    history,
  });
}));

router.post("/", requirePatient, validate(bookingSchema), asyncHandler(async (request, response) => {
  const { doctorId, slot, visitType, paymentMethod, patientDetails } = request.body;
  const date = atMidnightUtc(request.body.date);
  if (date < atMidnightUtc(new Date().toISOString().slice(0, 10))) throw new AppError(400, "Appointments must be booked for today or a future date.");
  const doctor = await Doctor.findOne({
    _id: doctorId,
    isActive: true,
    $or: [{ approvalStatus: "approved" }, { approvalStatus: { $exists: false } }],
  }).populate("hospital", "timeZone");
  if (!doctor) throw new AppError(404, "Doctor was not found.");
  if (isPastSlot(request.body.date, slot, doctor.hospital?.timeZone || "Asia/Kolkata")) throw new AppError(400, "Choose an appointment time in the future.");
  const appointmentId = new Appointment()._id;
  const availability = await DoctorAvailability.findOneAndUpdate(
    { doctor: doctor._id, date, isBlocked: { $ne: true }, slots: { $elemMatch: { startAt: slot, isBooked: false } } },
    { $set: { "slots.$.isBooked": true, "slots.$.appointment": appointmentId } },
    { new: true },
  );
  if (!availability) {
    const alternatives = await findAlternativeSlots(doctor._id, doctor.hospital?.timeZone || "Asia/Kolkata", request.body.date);
    throw new AppError(409, "That time is no longer available. Choose one of these openings or check another date.", { alternatives });
  }
  const activeSlotKey = `${doctor._id.toString()}:${date.toISOString().slice(0, 10)}:${slot}`;
  let appointment;
  try {
    const queueToken = await allocateQueueToken(doctor._id, date);
    appointment = await Appointment.create({
      _id: appointmentId,
      patient: request.patient._id,
      doctor: doctor._id,
      hospital: doctor.hospital?._id || doctor.hospital,
      department: doctor.department,
      date,
      slot,
      visitType: visitType || "in-person",
      reasonForVisit: request.body.reasonForVisit,
      patientDetails: {
        fullName: patientDetails.fullName,
        phone: patientDetails.phone,
        email: patientDetails.email,
        age: patientDetails.age,
        addressType: patientDetails.addressType,
        address: patientDetails.address,
        ...(patientDetails.locationConsent && patientDetails.location
          ? { location: { ...patientDetails.location, sharedAt: new Date() } }
          : {}),
      },
      priority: "normal",
      queueToken,
      amount: doctor.fees,
      paymentMethod,
      paymentStatus: paymentMethod === "cash-at-hospital" ? "pending" : "unpaid",
      status: "pending",
      activeSlotKey,
      statusHistory: [{ status: "pending", action: "created", changedBy: request.user._id }],
    });
    if (paymentMethod === "cash-at-hospital") {
      await Payment.create({
        appointment: appointment._id,
        patient: request.patient._id,
        paymentMethod,
        provider: "manual",
        amount: appointment.amount,
        currency: "INR",
        status: "pending",
        activePaymentKey: appointment._id.toString(),
        statusHistory: [{ status: "pending", changedBy: request.user._id, reason: "Cash at Hospital selected." }],
      });
    }
  } catch (error) {
    if (appointment) {
      await Appointment.deleteOne({ _id: appointmentId });
      await Payment.deleteOne({ appointment: appointmentId, paymentMethod: "cash-at-hospital", status: "pending" });
    }
    await releaseSlot(doctor._id, date, slot, appointmentId);
    throw error;
  }
  await publishAppointmentUpdate(appointment, {
    io: request.app.locals.io,
    title: "Appointment request received",
    message: `Your visit with ${doctor.name} was requested for ${request.body.date} at ${slot}.`,
    action: "created",
  });
  await publishClinicQueueUpdate(doctor._id, date, request.app.locals.io, doctor.averageConsultationMinutes || 15, doctor.hospital?.timeZone || "Asia/Kolkata");
  return response.status(201).json({ appointment: await Appointment.findById(appointment._id).populate(populateAppointment) });
}));

async function changeAppointmentStatus(request, id, status, reason, doctor) {
  const allowedFrom = Object.entries(appointmentTransitions)
    .filter(([, nextStatuses]) => nextStatuses.includes(status))
    .map(([currentStatus]) => currentStatus);
  if (!allowedFrom.length) throw new AppError(400, "That appointment status is not a supported transition.");

  const filter = { _id: id, ...(doctor ? { doctor: doctor._id } : {}) };
  const appointment = await Appointment.findOne(filter);
  if (!appointment) throw new AppError(404, "Appointment was not found.");
  if (!allowedFrom.includes(appointment.status)) {
    throw new AppError(409, `An appointment cannot move from ${appointment.status} to ${status}.`);
  }
  const assignedDoctor = doctor || await Doctor.findById(appointment.doctor).populate("hospital", "timeZone");
  if (status === "checked-in") {
    const timeZone = assignedDoctor?.hospital?.timeZone || "Asia/Kolkata";
    if (appointment.date.toISOString().slice(0, 10) !== hospitalClock(timeZone).date) {
      throw new AppError(400, "Patients can only be checked in on the appointment date.");
    }
  }
  if (status === "in-consultation" && appointment.status === "confirmed" && appointment.visitType !== "online") {
    throw new AppError(409, "Check the patient in before starting an in-person consultation.");
  }
  if (status === "in-consultation" && !isPastSlot(appointment.date, appointment.slot, assignedDoctor?.hospital?.timeZone || "Asia/Kolkata")) {
    throw new AppError(400, "A consultation can only start at or after the appointment time.");
  }
  if (status === "no-show" && !isPastSlot(appointment.date, appointment.slot, assignedDoctor?.hospital?.timeZone || "Asia/Kolkata")) {
    throw new AppError(400, "A patient can only be marked as a no-show after the appointment start time.");
  }

  let queueClaimed = false;
  if (status === "in-consultation") {
    const timeZone = assignedDoctor?.hospital?.timeZone || "Asia/Kolkata";
    const queue = await getQueueSnapshot(appointment.doctor, appointment.date, assignedDoctor?.averageConsultationMinutes || 15);
    if (queue.currentServing || findNextCallableAppointment(queue, timeZone)?.appointmentId !== appointment._id.toString()) {
      throw new AppError(409, "Call patients in queue order after their appointment time.");
    }
    await claimQueueForConsultation(appointment.doctor, appointment.date, appointment._id);
    queueClaimed = true;
  }
  const updated = await Appointment.findOneAndUpdate(
    { ...filter, status: appointment.status },
    transitionUpdate(status, request.user._id, reason),
    { new: true, runValidators: true },
  );
  if (!updated) {
    if (queueClaimed) await releaseQueueConsultation(appointment.doctor, appointment.date, appointment._id);
    throw new AppError(409, "This appointment changed. Refresh and try again.");
  }
  if (["rejected", "cancelled", "no-show"].includes(status)) {
    await releaseSlot(updated.doctor, updated.date, updated.slot, updated._id);
    await cancelUnpaidAppointmentPayments(updated._id, request.user._id, `Appointment ${status}.`);
  }
  if (status === "completed") await releaseQueueConsultation(updated.doctor, updated.date, updated._id);
  const titles = {
    confirmed: "Appointment confirmed",
    rejected: "Appointment declined",
    "checked-in": "Patient checked in",
    "in-consultation": "Consultation started",
    completed: "Consultation completed",
    cancelled: "Appointment cancelled",
    "no-show": "No-show recorded",
  };
  const reasonMessage = reason ? ` Reason: ${reason.slice(0, 350)}` : "";
  await publishAppointmentUpdate(updated, {
    io: request.app.locals.io,
    title: titles[status],
    message: `Your appointment for ${updated.date.toISOString().slice(0, 10)} at ${updated.slot} is now ${status.replaceAll("-", " ")}.${reasonMessage}`,
    action: status,
  });
  await publishClinicQueueUpdate(updated.doctor, updated.date, request.app.locals.io, assignedDoctor?.averageConsultationMinutes || 15, assignedDoctor?.hospital?.timeZone || "Asia/Kolkata");
  return updated;
}

router.patch("/:id/status", authorize("doctor", "staff_admin", "admin", "super_admin", "hospital_admin", "receptionist"), validate(statusSchema), asyncHandler(async (request, response) => {
  const id = objectId.safeParse(request.params.id);
  if (!id.success) throw new AppError(400, "A valid appointment ID is required.");
  const doctor = request.user.role === "doctor" ? await doctorProfile(request, true) : null;
  if (request.user.role === "doctor" && ["rejected", "cancelled"].includes(request.body.status) && !request.body.reason) {
    throw new AppError(400, `A reason is required when ${request.body.status === "rejected" ? "declining" : "cancelling"} an appointment.`);
  }
  const appointment = await changeAppointmentStatus(request, id.data, request.body.status, request.body.reason, doctor);
  return response.json({ appointment: await Appointment.findById(appointment._id).populate(populateAppointment) });
}));

router.patch("/:id/cancel", authorize("patient", "doctor", "staff_admin", "admin", "super_admin", "hospital_admin", "receptionist"), validate(cancellationSchema), asyncHandler(async (request, response) => {
  const id = objectId.safeParse(request.params.id);
  if (!id.success) throw new AppError(400, "A valid appointment ID is required.");
  let filter = {};
  let doctor = null;
  if (request.user.role === "patient") {
    if (!request.patient) throw new AppError(403, "A patient profile is required.");
    filter.patient = request.patient._id;
  } else if (request.user.role === "doctor") {
    doctor = await doctorProfile(request, true);
    if (!request.body.reason) throw new AppError(400, "A cancellation reason is required.");
    filter.doctor = doctor._id;
  }
  const appointment = await Appointment.findOne({ _id: id.data, ...filter });
  if (!appointment || !["pending", "confirmed"].includes(appointment.status)) throw new AppError(404, "An active appointment was not found.");
  const assignedDoctor = doctor || await Doctor.findById(appointment.doctor).populate("hospital", "timeZone");
  if (isPastSlot(appointment.date, appointment.slot, assignedDoctor?.hospital?.timeZone || "Asia/Kolkata")) throw new AppError(400, "Past appointments can’t be cancelled.");
  const updated = await Appointment.findOneAndUpdate(
    { _id: appointment._id, ...filter, status: appointment.status },
    transitionUpdate("cancelled", request.user._id, request.body.reason),
    { new: true, runValidators: true },
  );
  if (!updated) throw new AppError(409, "This appointment changed. Refresh and try again.");
  await releaseSlot(updated.doctor, updated.date, updated.slot, updated._id);
  await cancelUnpaidAppointmentPayments(updated._id, request.user._id, "Appointment cancelled.");
  const reasonMessage = request.body.reason ? ` Reason: ${request.body.reason.slice(0, 350)}` : "";
  await publishAppointmentUpdate(updated, {
    io: request.app.locals.io,
    title: "Appointment cancelled",
    message: `Your appointment for ${updated.date.toISOString().slice(0, 10)} has been cancelled.${reasonMessage}`,
    action: "cancelled",
  });
  await publishClinicQueueUpdate(updated.doctor, updated.date, request.app.locals.io, assignedDoctor?.averageConsultationMinutes || 15, assignedDoctor?.hospital?.timeZone || "Asia/Kolkata");
  return response.json({ appointment: await Appointment.findById(updated._id).populate(populateAppointment) });
}));

router.patch("/:id/complete", authorize("doctor", "staff_admin", "admin", "super_admin", "hospital_admin", "receptionist"), asyncHandler(async (request, response) => {
  const id = objectId.safeParse(request.params.id);
  if (!id.success) throw new AppError(400, "A valid appointment ID is required.");
  const doctor = request.user.role === "doctor" ? await doctorProfile(request, true) : null;
  const appointment = await changeAppointmentStatus(request, id.data, "completed", undefined, doctor);
  return response.json({ appointment: await Appointment.findById(appointment._id).populate(populateAppointment) });
}));

router.patch("/:id/reschedule", authorize("patient", "doctor"), validate(z.object({
  date: daySchema,
  slot: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
})), asyncHandler(async (request, response) => {
  const id = objectId.safeParse(request.params.id);
  if (!id.success) throw new AppError(400, "A valid appointment ID is required.");
  const filter = { _id: id.data, status: { $in: ["pending", "confirmed"] } };
  let assignedDoctorProfile = null;
  if (request.user.role === "patient") {
    if (!request.patient) throw new AppError(403, "A patient profile is required.");
    filter.patient = request.patient._id;
  } else {
    assignedDoctorProfile = await doctorProfile(request, true);
    filter.doctor = assignedDoctorProfile._id;
  }
  const appointment = await Appointment.findOne(filter);
  if (!appointment) throw new AppError(404, "An active appointment was not found.");
  const nextDate = atMidnightUtc(request.body.date);
  const nextSlot = request.body.slot;
  const doctor = assignedDoctorProfile || await Doctor.findById(appointment.doctor).populate("hospital", "timeZone");
  if (!doctor || !doctor.isActive) throw new AppError(404, "Doctor was not found.");
  const timeZone = doctor.hospital?.timeZone || "Asia/Kolkata";
  if (isPastSlot(appointment.date, appointment.slot, timeZone)) throw new AppError(400, "Past appointments can’t be rescheduled.");
  if (isPastSlot(request.body.date, nextSlot, timeZone)) throw new AppError(400, "Choose a future appointment time.");
  if (appointment.date.toISOString() === nextDate.toISOString() && appointment.slot === nextSlot) throw new AppError(400, "Choose a different appointment time.");
  const newReservation = await DoctorAvailability.findOneAndUpdate(
    { doctor: appointment.doctor, date: nextDate, isBlocked: { $ne: true }, slots: { $elemMatch: { startAt: nextSlot, isBooked: false } } },
    { $set: { "slots.$.isBooked": true, "slots.$.appointment": appointment._id } },
    { new: true },
  );
  if (!newReservation) {
    const alternatives = await findAlternativeSlots(appointment.doctor, timeZone, request.body.date);
    throw new AppError(409, "That time is no longer available. Choose one of these openings or check another date.", { alternatives });
  }
  let nextQueueToken;
  try {
    nextQueueToken = await allocateQueueToken(appointment.doctor, nextDate);
  } catch (error) {
    await releaseSlot(appointment.doctor, nextDate, nextSlot, appointment._id);
    throw error;
  }
  const oldDate = appointment.date;
  const oldSlot = appointment.slot;
  const updated = await Appointment.findOneAndUpdate(
    { _id: appointment._id, ...filter, status: appointment.status, date: oldDate, slot: oldSlot },
    {
      $set: {
        date: nextDate,
        slot: nextSlot,
        queueToken: nextQueueToken,
        activeSlotKey: `${appointment.doctor.toString()}:${request.body.date}:${nextSlot}`,
      },
      $unset: { queueApproachingNotifiedAt: 1 },
      $push: {
        statusHistory: rescheduleHistory(appointment.status, request.user._id, oldDate, oldSlot, nextDate, nextSlot),
      },
    },
    { new: true, runValidators: true },
  );
  if (!updated) {
    await releaseSlot(appointment.doctor, nextDate, nextSlot, appointment._id);
    throw new AppError(409, "This appointment changed. Refresh and try again.");
  }
  await releaseSlot(appointment.doctor, oldDate, oldSlot, appointment._id);
  await publishAppointmentUpdate(updated, {
    io: request.app.locals.io,
    title: "Appointment rescheduled",
    message: `Your appointment is now set for ${request.body.date} at ${nextSlot}.`,
    action: "rescheduled",
    previousDate: oldDate,
  });
  await publishClinicQueueUpdate(updated.doctor, oldDate, request.app.locals.io, doctor.averageConsultationMinutes || 15, timeZone);
  if (oldDate.valueOf() !== nextDate.valueOf()) {
    await publishClinicQueueUpdate(updated.doctor, nextDate, request.app.locals.io, doctor.averageConsultationMinutes || 15, timeZone);
  }
  return response.json({ appointment: await Appointment.findById(updated._id).populate(populateAppointment) });
}));

router.post("/:id/follow-up", authorize("doctor"), validate(followUpSchema), asyncHandler(async (request, response) => {
  const id = objectId.safeParse(request.params.id);
  if (!id.success) throw new AppError(400, "A valid appointment ID is required.");
  const doctor = await doctorProfile(request, true);
  const original = await Appointment.findOne({ _id: id.data, doctor: doctor._id, status: "completed" });
  if (!original) throw new AppError(404, "A completed appointment for your patient was not found.");
  if (!doctor.isActive) throw new AppError(403, "Your doctor account is inactive.");
  const date = atMidnightUtc(request.body.date);
  const timeZone = doctor.hospital?.timeZone || "Asia/Kolkata";
  if (isPastSlot(request.body.date, request.body.slot, timeZone)) throw new AppError(400, "Choose a future follow-up time.");
  const followUpId = new Appointment()._id;
  const reservation = await DoctorAvailability.findOneAndUpdate(
    { doctor: doctor._id, date, isBlocked: { $ne: true }, slots: { $elemMatch: { startAt: request.body.slot, isBooked: false } } },
    { $set: { "slots.$.isBooked": true, "slots.$.appointment": followUpId } },
    { new: true },
  );
  if (!reservation) {
    const alternatives = await findAlternativeSlots(doctor._id, timeZone, request.body.date);
    throw new AppError(409, "That follow-up time is no longer available. Choose another opening.", { alternatives });
  }
  let followUp;
  try {
    const queueToken = await allocateQueueToken(doctor._id, date);
    followUp = await Appointment.create({
      _id: followUpId,
      patient: original.patient,
      doctor: doctor._id,
      hospital: doctor.hospital?._id || doctor.hospital,
      department: doctor.department,
      date,
      slot: request.body.slot,
      visitType: original.visitType,
      reasonForVisit: request.body.reasonForVisit || "Follow-up visit",
      priority: "normal",
      queueToken,
      amount: doctor.fees,
      status: "pending",
      followUpOf: original._id,
      activeSlotKey: `${doctor._id.toString()}:${request.body.date}:${request.body.slot}`,
      statusHistory: [{
        status: "pending",
        action: "created",
        changedBy: request.user._id,
        reason: "Follow-up requested by the doctor.",
      }],
    });
  } catch (error) {
    await releaseSlot(doctor._id, date, request.body.slot, followUpId);
    throw error;
  }
  await publishAppointmentUpdate(followUp, {
    io: request.app.locals.io,
    title: "Follow-up requested",
    message: `Your doctor requested a follow-up for ${request.body.date} at ${request.body.slot}.`,
    action: "created",
  });
  await publishClinicQueueUpdate(doctor._id, date, request.app.locals.io, doctor.averageConsultationMinutes || 15, doctor.hospital?.timeZone || "Asia/Kolkata");
  return response.status(201).json({ appointment: await Appointment.findById(followUp._id).populate(populateAppointment) });
}));

export default router;

export const notificationsRouter = Router();
notificationsRouter.use(requireAuth);
notificationsRouter.get("/", asyncHandler(async (request, response) => {
  const notifications = await Notification.find({ user: request.user._id }).sort({ createdAt: -1 }).limit(50);
  return response.json({ notifications });
}));
notificationsRouter.patch("/:id/read", asyncHandler(async (request, response) => {
  const notification = await Notification.findOneAndUpdate({ _id: request.params.id, user: request.user._id }, { readAt: new Date() }, { new: true });
  if (!notification) throw new AppError(404, "Notification was not found.");
  return response.json({ notification });
}));

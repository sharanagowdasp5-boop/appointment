import { Router } from "express";
import { z } from "zod";
import { Appointment, Doctor, DoctorAvailability, Notification, Patient } from "../models.js";
import { AppError, asyncHandler, authorize, objectId, requireAuth, requirePatient, validate } from "../middleware.js";
import { isPastSlot } from "../time.js";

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
});
const populateAppointment = [
  { path: "doctor", select: "name speciality image fees hospital", populate: { path: "hospital", select: "name timeZone" } },
  { path: "patient", select: "user phone age gender", populate: { path: "user", select: "name email phone" } },
  { path: "hospital", select: "name" },
];

async function notifyAppointment(appointment, title, message) {
  try {
    const [patient, doctor] = await Promise.all([
      Patient.findById(appointment.patient).select("user"),
      Doctor.findById(appointment.doctor).select("user"),
    ]);
    const recipients = [patient?.user, doctor?.user].filter(Boolean);
    if (recipients.length) await Notification.insertMany(recipients.map((user) => ({ user, type: "appointment", title, message, appointment: appointment._id })));
  } catch (error) {
    console.error("Could not save appointment notification", error);
  }
}

async function releaseSlot(doctor, date, slot, appointmentId) {
  await DoctorAvailability.updateOne(
    { doctor, date, slots: { $elemMatch: { startAt: slot, appointment: appointmentId } } },
    { $set: { "slots.$.isBooked": false, "slots.$.appointment": null } },
  );
}

router.use(requireAuth);

router.get("/me", asyncHandler(async (request, response) => {
  let filter = {};
  if (request.user.role === "patient") {
    if (!request.patient) throw new AppError(403, "A patient profile is required.");
    filter.patient = request.patient._id;
  } else if (request.user.role === "doctor") {
    const doctor = await Doctor.findOne({ user: request.user._id });
    if (!doctor) throw new AppError(404, "Doctor profile was not found.");
    if (doctor.approvalStatus && doctor.approvalStatus !== "approved") throw new AppError(403, "Your doctor registration must be approved before viewing patient appointments.");
    filter.doctor = doctor._id;
  } else if (!["staff_admin", "admin", "super_admin", "hospital_admin", "receptionist"].includes(request.user.role)) {
    throw new AppError(403, "You don’t have permission to view appointments.");
  }
  const appointments = await Appointment.find(filter).sort({ date: -1 }).limit(100).populate(populateAppointment);
  return response.json({ appointments });
}));

router.post("/", requirePatient, validate(bookingSchema), asyncHandler(async (request, response) => {
  const { doctorId, slot, visitType } = request.body;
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
    { doctor: doctor._id, date, slots: { $elemMatch: { startAt: slot, isBooked: false } } },
    { $set: { "slots.$.isBooked": true, "slots.$.appointment": appointmentId } },
    { new: true },
  );
  if (!availability) throw new AppError(409, "That time is no longer available. Please choose another opening.");
  const activeSlotKey = `${doctor._id.toString()}:${date.toISOString().slice(0, 10)}:${slot}`;
  let appointment;
  try {
    appointment = await Appointment.create({
      _id: appointmentId,
      patient: request.patient._id,
      doctor: doctor._id,
      hospital: doctor.hospital?._id || doctor.hospital,
      department: doctor.department,
      date,
      slot,
      visitType: visitType || "in-person",
      amount: doctor.fees,
      status: "pending",
      activeSlotKey,
    });
  } catch (error) {
    await releaseSlot(doctor._id, date, slot, appointmentId);
    throw error;
  }
  await notifyAppointment(appointment, "Appointment request received", `Your visit with ${doctor.name} was requested for ${request.body.date} at ${slot}.`);
  return response.status(201).json({ appointment: await Appointment.findById(appointment._id).populate(populateAppointment) });
}));

router.patch("/:id/status", authorize("doctor", "staff_admin", "admin", "super_admin", "hospital_admin", "receptionist"), validate(z.object({
  status: z.enum(["confirmed", "rejected"]),
})), asyncHandler(async (request, response) => {
  const id = objectId.safeParse(request.params.id);
  if (!id.success) throw new AppError(400, "A valid appointment ID is required.");
  const filter = { _id: id.data, status: "pending" };
  if (request.user.role === "doctor") {
    const doctor = await Doctor.findOne({ user: request.user._id });
    if (!doctor) throw new AppError(404, "Doctor profile was not found.");
    if (doctor.approvalStatus && doctor.approvalStatus !== "approved") throw new AppError(403, "Your doctor registration must be approved before managing appointments.");
    filter.doctor = doctor._id;
  }
  const update = { $set: { status: request.body.status } };
  if (request.body.status === "rejected") update.$unset = { activeSlotKey: 1 };
  const appointment = await Appointment.findOneAndUpdate(filter, update, { new: true, runValidators: true });
  if (!appointment) throw new AppError(404, "A pending appointment was not found.");
  if (request.body.status === "rejected") {
    await releaseSlot(appointment.doctor, appointment.date, appointment.slot, appointment._id);
  }
  await notifyAppointment(
    appointment,
    request.body.status === "confirmed" ? "Appointment accepted" : "Appointment declined",
    request.body.status === "confirmed"
      ? `Your appointment for ${appointment.date.toISOString().slice(0, 10)} at ${appointment.slot} is confirmed.`
      : `Your appointment request for ${appointment.date.toISOString().slice(0, 10)} could not be accepted. You can choose another time.`,
  );
  return response.json({ appointment: await Appointment.findById(appointment._id).populate(populateAppointment) });
}));

router.patch("/:id/cancel", authorize("patient", "staff_admin", "admin", "super_admin", "hospital_admin", "receptionist"), asyncHandler(async (request, response) => {
  const id = objectId.safeParse(request.params.id);
  if (!id.success) throw new AppError(400, "A valid appointment ID is required.");
  const filter = { _id: id.data, status: { $in: ["pending", "confirmed"] } };
  if (request.user.role === "patient") filter.patient = request.patient?._id;
  const appointment = await Appointment.findOne(filter);
  if (!appointment) throw new AppError(404, "An active appointment was not found.");
  const doctor = await Doctor.findById(appointment.doctor).populate("hospital", "timeZone");
  if (isPastSlot(appointment.date, appointment.slot, doctor?.hospital?.timeZone || "Asia/Kolkata")) throw new AppError(400, "Past appointments can’t be cancelled.");
  appointment.status = "cancelled";
  appointment.set("activeSlotKey", undefined);
  await appointment.save();
  await releaseSlot(appointment.doctor, appointment.date, appointment.slot, appointment._id);
  await notifyAppointment(appointment, "Appointment cancelled", `Your appointment for ${appointment.date.toISOString().slice(0, 10)} has been cancelled.`);
  return response.json({ appointment });
}));

router.patch("/:id/complete", authorize("doctor", "staff_admin", "admin", "super_admin", "hospital_admin", "receptionist"), asyncHandler(async (request, response) => {
  const id = objectId.safeParse(request.params.id);
  if (!id.success) throw new AppError(400, "A valid appointment ID is required.");
  const filter = { _id: id.data, status: "confirmed" };
  if (request.user.role === "doctor") {
    const doctor = await Doctor.findOne({ user: request.user._id });
    if (!doctor) throw new AppError(404, "Doctor profile was not found.");
    if (doctor.approvalStatus && doctor.approvalStatus !== "approved") throw new AppError(403, "Your doctor registration must be approved before managing appointments.");
    filter.doctor = doctor._id;
  }
  const appointment = await Appointment.findOne(filter);
  if (!appointment) throw new AppError(404, "An active appointment was not found.");
  appointment.status = "completed";
  await appointment.save();
  await notifyAppointment(appointment, "Appointment completed", "Your visit has been marked complete. You can now leave feedback.");
  return response.json({ appointment: await Appointment.findById(appointment._id).populate(populateAppointment) });
}));

router.patch("/:id/reschedule", authorize("patient"), requirePatient, validate(z.object({
  date: daySchema,
  slot: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
})), asyncHandler(async (request, response) => {
  const id = objectId.safeParse(request.params.id);
  if (!id.success) throw new AppError(400, "A valid appointment ID is required.");
  const filter = { _id: id.data, patient: request.patient._id, status: { $in: ["pending", "confirmed"] } };
  const appointment = await Appointment.findOne(filter);
  if (!appointment) throw new AppError(404, "An active appointment was not found.");
  const nextDate = atMidnightUtc(request.body.date);
  const nextSlot = request.body.slot;
  const doctor = await Doctor.findById(appointment.doctor).populate("hospital", "timeZone");
  if (!doctor || !doctor.isActive) throw new AppError(404, "Doctor was not found.");
  if (isPastSlot(request.body.date, nextSlot, doctor.hospital?.timeZone || "Asia/Kolkata")) throw new AppError(400, "Choose a future appointment time.");
  if (appointment.date.toISOString() === nextDate.toISOString() && appointment.slot === nextSlot) throw new AppError(400, "Choose a different appointment time.");
  const newReservation = await DoctorAvailability.findOneAndUpdate(
    { doctor: appointment.doctor, date: nextDate, slots: { $elemMatch: { startAt: nextSlot, isBooked: false } } },
    { $set: { "slots.$.isBooked": true, "slots.$.appointment": appointment._id } },
    { new: true },
  );
  if (!newReservation) throw new AppError(409, "That time is no longer available. Please choose another opening.");
  const oldDate = appointment.date;
  const oldSlot = appointment.slot;
  try {
    appointment.date = nextDate;
    appointment.slot = nextSlot;
    appointment.set("activeSlotKey", `${appointment.doctor.toString()}:${nextDate.toISOString().slice(0, 10)}:${nextSlot}`);
    await appointment.save();
  } catch (error) {
    await releaseSlot(appointment.doctor, nextDate, nextSlot, appointment._id);
    throw error;
  }
  await releaseSlot(appointment.doctor, oldDate, oldSlot, appointment._id);
  await notifyAppointment(appointment, "Appointment rescheduled", `Your appointment is now set for ${request.body.date} at ${nextSlot}.`);
  return response.json({ appointment: await Appointment.findById(appointment._id).populate(populateAppointment) });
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

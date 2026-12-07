import { Appointment, ClinicQueue, Doctor, Notification } from "../models/index.js";
import { AppError } from "../middleware/index.js";
import { isPastSlot } from "../helpers/time.js";

const activeStatuses = ["confirmed", "checked-in", "in-consultation"];
const tokenStatuses = ["pending", ...activeStatuses];
const priorityOrder = { emergency: 0, urgent: 1, normal: 2 };

export async function allocateQueueToken(doctorId, date) {
  const filter = { doctor: doctorId, date };
  try {
    const queue = await ClinicQueue.findOneAndUpdate(
      filter,
      { $inc: { lastToken: 1 } },
      { new: true, upsert: true, setDefaultsOnInsert: true },
    );
    if (!queue) throw new Error("Could not allocate a clinic queue token.");
    return queue.lastToken;
  } catch (error) {
    if (error?.code !== 11000) throw error;
    const queue = await ClinicQueue.findOneAndUpdate(filter, { $inc: { lastToken: 1 } }, { new: true });
    if (!queue) throw new Error("Could not allocate a clinic queue token after a concurrent queue update.");
    return queue.lastToken;
  }
}

export async function claimQueueForConsultation(doctorId, date, appointmentId) {
  const activeConsultation = await Appointment.findOne({
    doctor: doctorId,
    date,
    status: "in-consultation",
    _id: { $ne: appointmentId },
  });
  if (activeConsultation) throw new AppError(409, "A patient is already in consultation.");

  try {
    await ClinicQueue.findOneAndUpdate(
      { doctor: doctorId, date },
      { $setOnInsert: { lastToken: 0, isPaused: false, currentAppointment: null } },
      { new: true, upsert: true, setDefaultsOnInsert: true },
    );
  } catch (error) {
    if (error?.code !== 11000) throw error;
  }

  const queue = await ClinicQueue.findOneAndUpdate(
    { doctor: doctorId, date, isPaused: { $ne: true }, currentAppointment: null },
    { $set: { currentAppointment: appointmentId } },
    { new: true },
  );
  if (queue) return queue;
  const existing = await ClinicQueue.findOne({ doctor: doctorId, date });
  if (existing?.isPaused) throw new AppError(409, "The clinic queue is paused.");
  throw new AppError(409, "Another patient is already in consultation.");
}

export async function releaseQueueConsultation(doctorId, date, appointmentId) {
  await ClinicQueue.updateOne(
    { doctor: doctorId, date, currentAppointment: appointmentId },
    { $set: { currentAppointment: null } },
  );
}

export async function setQueuePaused(doctorId, date, isPaused) {
  const filter = { doctor: doctorId, date };
  try {
    return await ClinicQueue.findOneAndUpdate(
      filter,
      { $set: { isPaused } },
      { new: true, upsert: true, setDefaultsOnInsert: true },
    );
  } catch (error) {
    if (error?.code !== 11000) throw error;
    return ClinicQueue.findOneAndUpdate(filter, { $set: { isPaused } }, { new: true });
  }
}

async function ensureQueueTokens(doctorId, date) {
  const missing = await Appointment.find({
    doctor: doctorId,
    date,
    status: { $in: tokenStatuses },
    $or: [{ queueToken: { $exists: false } }, { queueToken: null }],
  }).sort({ slot: 1, createdAt: 1 }).select("_id");

  for (const appointment of missing) {
    const queueToken = await allocateQueueToken(doctorId, date);
    await Appointment.updateOne(
      { _id: appointment._id, $or: [{ queueToken: { $exists: false } }, { queueToken: null }] },
      { $set: { queueToken } },
    );
  }
}

function compareQueueAppointments(first, second) {
  if (first.status === "in-consultation" && second.status !== "in-consultation") return -1;
  if (second.status === "in-consultation" && first.status !== "in-consultation") return 1;
  const priorityDifference = (priorityOrder[first.priority] ?? priorityOrder.normal)
    - (priorityOrder[second.priority] ?? priorityOrder.normal);
  if (priorityDifference) return priorityDifference;
  const slotDifference = String(first.slot).localeCompare(String(second.slot));
  if (slotDifference) return slotDifference;
  return (first.queueToken ?? Number.MAX_SAFE_INTEGER) - (second.queueToken ?? Number.MAX_SAFE_INTEGER);
}

export function buildQueueSnapshot(appointments, queueState, averageConsultationMinutes = 15, date = new Date()) {
  const sorted = [...appointments].sort(compareQueueAppointments);
  const isPaused = Boolean(queueState?.isPaused);
  const rows = sorted.map((appointment, index) => {
    const patient = appointment.patient;
    const user = patient && typeof patient === "object" ? patient.user : null;
    const patientsAhead = sorted.slice(0, index)
      .filter((ahead) => ["checked-in", "in-consultation"].includes(ahead.status)).length;
    return {
      appointmentId: appointment._id.toString(),
      queueToken: appointment.queueToken ?? null,
      patientName: user?.name || "Patient",
      patientUserId: user?._id?.toString() || user?.toString() || null,
      slot: appointment.slot,
      visitType: appointment.visitType || "in-person",
      status: appointment.status,
      priority: appointment.priority || "normal",
      position: index + 1,
      patientsAhead,
      estimatedWaitMinutes: isPaused ? null : patientsAhead * averageConsultationMinutes,
    };
  });
  const currentServing = rows.find((row) => row.status === "in-consultation");
  return {
    date: date.toISOString().slice(0, 10),
    isPaused,
    averageConsultationMinutes,
    currentServing: currentServing ? {
      appointmentId: currentServing.appointmentId,
      queueToken: currentServing.queueToken,
      slot: currentServing.slot,
    } : null,
    waitingCount: rows.filter((row) => row.status === "checked-in").length,
    scheduledCount: rows.length,
    appointments: rows,
  };
}

export function findNextCallableAppointment(queue, timeZone) {
  return queue.appointments.find((appointment) => isPastSlot(queue.date, appointment.slot, timeZone)
    && (appointment.status === "checked-in"
      || (appointment.status === "confirmed" && appointment.visitType === "online")));
}

export async function getQueueSnapshot(doctorId, date, averageConsultationMinutes = 15) {
  await ensureQueueTokens(doctorId, date);
  const [queueState, appointments] = await Promise.all([
    ClinicQueue.findOne({ doctor: doctorId, date }),
    Appointment.find({ doctor: doctorId, date, status: { $in: activeStatuses } })
      .populate({ path: "patient", select: "user", populate: { path: "user", select: "name" } }),
  ]);
  return buildQueueSnapshot(appointments, queueState, averageConsultationMinutes, date);
}

export async function notifyQueueApproachingPatients(appointments, io, date, timeZone = "Asia/Kolkata", isPaused = false) {
  if (isPaused) return;
  const notices = [];
  for (const appointment of appointments) {
    if (appointment.status !== "checked-in"
      || appointment.patientsAhead > 1
      || !appointment.patientUserId
      || !isPastSlot(date, appointment.slot, timeZone)) continue;
    const updated = await Appointment.updateOne(
      {
        _id: appointment.appointmentId,
        $or: [{ queueApproachingNotifiedAt: { $exists: false } }, { queueApproachingNotifiedAt: null }],
      },
      { $set: { queueApproachingNotifiedAt: new Date() } },
    );
    if (!updated.modifiedCount) continue;
    const message = appointment.patientsAhead === 0
      ? "You are next in the clinic queue."
      : "One patient is ahead of you in the clinic queue.";
    notices.push({
      user: appointment.patientUserId,
      type: "appointment",
      title: "Your turn is approaching",
      message,
      appointment: appointment.appointmentId,
    });
    io?.to(appointment.patientUserId).emit("queue:update", {
      appointmentId: appointment.appointmentId,
      queueToken: appointment.queueToken,
      patientsAhead: appointment.patientsAhead,
      estimatedWaitMinutes: appointment.estimatedWaitMinutes,
    });
  }
  if (!notices.length) return;
  try {
    await Notification.insertMany(notices);
  } catch (error) {
    console.error("Could not save queue approach notifications", error);
  }
}

export async function publishClinicQueueUpdate(doctorId, date, io, averageConsultationMinutes = 15, timeZone = "Asia/Kolkata") {
  const [snapshot, doctor] = await Promise.all([
    getQueueSnapshot(doctorId, date, averageConsultationMinutes),
    Doctor.findById(doctorId).select("user hospital"),
  ]);
  await notifyQueueApproachingPatients(snapshot.appointments, io, date, timeZone, snapshot.isPaused);

  const doctorQueue = {
    ...snapshot,
    appointments: snapshot.appointments.map(({ patientUserId, ...appointment }) => appointment),
  };
  if (doctor?.user) io?.to(doctor.user.toString()).emit("queue:update", doctorQueue);
  for (const appointment of snapshot.appointments) {
    if (!appointment.patientUserId) continue;
    io?.to(appointment.patientUserId).emit("queue:update", {
      appointmentId: appointment.appointmentId,
      queueToken: appointment.queueToken,
      currentServing: snapshot.currentServing,
      patientsAhead: appointment.patientsAhead,
      estimatedWaitMinutes: appointment.estimatedWaitMinutes,
      isPaused: snapshot.isPaused,
    });
  }
  io?.to("staff").emit("queue:update", {
    doctorId: doctorId.toString(),
    date: snapshot.date,
    isPaused: snapshot.isPaused,
    currentServing: snapshot.currentServing,
    waitingCount: snapshot.waitingCount,
    scheduledCount: snapshot.scheduledCount,
  });
  if (doctor?.hospital) {
    io?.to(`hospital:${doctor.hospital.toString()}`).emit("queue:update", {
      doctorId: doctorId.toString(),
      date: snapshot.date,
      isPaused: snapshot.isPaused,
      currentServing: snapshot.currentServing,
      waitingCount: snapshot.waitingCount,
      scheduledCount: snapshot.scheduledCount,
    });
  }
  return doctorQueue;
}

export { activeStatuses as activeQueueStatuses };

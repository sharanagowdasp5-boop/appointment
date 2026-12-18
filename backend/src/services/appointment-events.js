import { Doctor, Notification, Patient } from "../models/index.js";

export function publishAvailabilityUpdate(io, doctorId, dates) {
  for (const date of new Set(dates.map((value) => new Date(value).toISOString().slice(0, 10)))) {
    io?.to("availability").emit("availability:update", {
      doctorId: doctorId.toString(),
      date,
    });
  }
}

export async function publishAppointmentUpdate(appointment, { io, title, message, action, previousDate }) {
  let recipients = [];
  let assignedHospital = appointment.hospital;
  try {
    const [patient, doctor] = await Promise.all([
      Patient.findById(appointment.patient).select("user"),
      Doctor.findById(appointment.doctor).select("user hospital"),
    ]);
    assignedHospital ||= doctor?.hospital;
    recipients = [patient?.user, doctor?.user].filter(Boolean);
    if (recipients.length) {
      await Notification.insertMany(recipients.map((user) => ({
        user,
        type: "appointment",
        title,
        message,
        appointment: appointment._id,
      })));
    }
  } catch (error) {
    console.error("Could not save appointment notification", error);
  }

  const payload = {
    appointmentId: appointment._id.toString(),
    action,
    status: appointment.status,
    date: appointment.date.toISOString().slice(0, 10),
    slot: appointment.slot,
    changedAt: new Date().toISOString(),
  };
  publishAvailabilityUpdate(io, appointment.doctor, previousDate ? [appointment.date, previousDate] : [appointment.date]);
  for (const recipient of recipients) io?.to(recipient.toString()).emit("appointment:update", payload);
  io?.to("staff").emit("appointment:update", payload);
  if (assignedHospital) io?.to(`hospital:${assignedHospital.toString()}`).emit("appointment:update", payload);
}

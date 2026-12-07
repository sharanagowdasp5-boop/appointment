import { Appointment, Notification, Payment } from "../models/index.js";

export async function publishPaymentUpdate({ io, userId, payment, title, message }) {
  try {
    await Notification.create({
      user: userId,
      type: "payment",
      title,
      message,
      appointment: payment.appointment,
    });
  } catch (error) {
    console.error("Could not save payment notification", error);
  }
  io?.to(userId.toString()).emit("payment:update", {
    paymentId: payment._id.toString(),
    appointmentId: payment.appointment.toString(),
    status: payment.status,
  });
}

export async function cancelUnpaidAppointmentPayments(appointmentId, changedBy, reason) {
  await Payment.updateMany(
    { appointment: appointmentId, status: { $in: ["created", "processing", "pending", "failed"] } },
    {
      $set: { status: "cancelled", failureReason: reason },
      $unset: { activePaymentKey: 1 },
      $push: { statusHistory: { status: "cancelled", changedBy, reason } },
    },
  );
  await Appointment.updateOne(
    { _id: appointmentId, paymentStatus: { $in: ["unpaid", "pending", "processing", "failed"] } },
    { $set: { paymentStatus: "cancelled" } },
  );
}

import { Router } from "express";
import crypto from "node:crypto";
import Razorpay from "razorpay";
import { z } from "zod";
import { Appointment, Notification, Payment } from "../models.js";
import { AppError, asyncHandler, requireAuth, requirePatient, validate } from "../middleware.js";

const router = Router();
router.use(requireAuth, requirePatient);

function razorpayClient() {
  const { RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET } = process.env;
  if (!RAZORPAY_KEY_ID || !RAZORPAY_KEY_SECRET) throw new AppError(503, "Online payments are not configured. Please contact the hospital.");
  return new Razorpay({ key_id: RAZORPAY_KEY_ID, key_secret: RAZORPAY_KEY_SECRET });
}

router.post("/order", validate(z.object({ appointmentId: z.string().regex(/^[a-f\d]{24}$/i) })), asyncHandler(async (request, response) => {
  const appointment = await Appointment.findOne({ _id: request.body.appointmentId, patient: request.patient._id });
  if (!appointment) throw new AppError(404, "Appointment was not found.");
  if (appointment.status === "cancelled" || appointment.status === "completed") throw new AppError(400, "This appointment can’t be paid.");
  if (appointment.status !== "confirmed") throw new AppError(400, "Wait for the doctor to confirm this appointment before paying.");
  if (appointment.paymentStatus === "paid") throw new AppError(409, "This appointment has already been paid.");
  const client = razorpayClient();
  const order = await client.orders.create({
    amount: Math.round(appointment.amount * 100),
    currency: "INR",
    receipt: `mb-${appointment._id.toString().slice(-20)}`,
    notes: { appointmentId: appointment._id.toString(), patientId: request.patient._id.toString() },
  });
  await Payment.create({
    appointment: appointment._id,
    patient: request.patient._id,
    providerOrderId: order.id,
    amount: appointment.amount,
    currency: "INR",
    status: "created",
  });
  appointment.paymentStatus = "pending";
  await appointment.save();
  return response.status(201).json({ order: { id: order.id, amount: order.amount, currency: order.currency }, keyId: process.env.RAZORPAY_KEY_ID });
}));

router.post("/verify", validate(z.object({
  appointmentId: z.string().regex(/^[a-f\d]{24}$/i),
  razorpay_order_id: z.string().min(1).max(100),
  razorpay_payment_id: z.string().min(1).max(100),
  razorpay_signature: z.string().min(1).max(256),
})), asyncHandler(async (request, response) => {
  const appointment = await Appointment.findOne({ _id: request.body.appointmentId, patient: request.patient._id });
  if (!appointment) throw new AppError(404, "Appointment was not found.");
  const payment = await Payment.findOne({ appointment: appointment._id, patient: request.patient._id, providerOrderId: request.body.razorpay_order_id });
  if (!payment) throw new AppError(400, "This payment order is not valid for the appointment.");
  if (!process.env.RAZORPAY_KEY_SECRET) throw new AppError(503, "Online payments are not configured.");
  const expected = crypto.createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
    .update(`${request.body.razorpay_order_id}|${request.body.razorpay_payment_id}`)
    .digest();
  const received = Buffer.from(request.body.razorpay_signature, "hex");
  if (expected.length !== received.length || !crypto.timingSafeEqual(expected, received)) throw new AppError(400, "Payment verification failed.");
  if (payment.status !== "paid") {
    payment.providerPaymentId = request.body.razorpay_payment_id;
    payment.status = "paid";
    await payment.save();
    appointment.paymentStatus = "paid";
    await appointment.save();
    try {
      await Notification.create({ user: request.user._id, type: "payment", title: "Payment received", message: "Your appointment payment has been confirmed.", appointment: appointment._id });
    } catch (error) {
      console.error("Could not save payment notification", error);
    }
  }
  return response.json({ payment: { id: payment._id, status: payment.status }, appointmentId: appointment._id });
}));

export default router;

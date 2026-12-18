import crypto from "node:crypto";
import { Appointment, AuditLog, Patient, Payment } from "../models/index.js";
import { AppError, asyncHandler, authorize, requireAuth, requirePatient, validate } from "../middleware/index.js";
import { createRazorpayClient, razorpayConfigured, verifyRazorpayWebhookSignature } from "../services/payment-provider.js";
import { publishPaymentUpdate } from "../services/payment-events.js";
import { isWhatsAppConfigured, sendAppointmentBookingSlip } from "../services/whatsapp.js";
import { paymentIdSchema } from "../validators/payments.js";

export async function paymentOptions(_request, response) {
  return response.json({
    methods: {
      razorpay: razorpayConfigured(),
      cashAtHospital: true,
    },
  });
}

async function sendPaymentConfirmationOnWhatsApp(appointmentId) {
  if (!isWhatsAppConfigured()) return;
  try {
    const appointment = await Appointment.findById(appointmentId).populate({
      path: "doctor",
      select: "name hospital",
      populate: { path: "hospital", select: "name" },
    });
    if (!appointment?.patientDetails?.whatsappConsent) return;
    await sendAppointmentBookingSlip({
      phone: appointment.patientDetails.phone,
      patientName: appointment.patientDetails.fullName,
      doctorName: appointment.doctor?.name || "Your clinician",
      hospitalName: appointment.doctor?.hospital?.name || "MediBook Health",
      date: appointment.date.toISOString().slice(0, 10),
      slot: appointment.slot,
      queueToken: appointment.queueToken,
      confirmationStatus: "Payment verified",
    });
  } catch (error) {
    console.error("WhatsApp payment confirmation delivery failed", {
      status: error.status,
      code: error.code,
    });
  }
}

export async function paymentsHandler1(request, response) {
  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!webhookSecret) throw new AppError(503, "Razorpay webhook verification is not configured.");
  if (!verifyRazorpayWebhookSignature(request.rawBody, request.get("x-razorpay-signature"), webhookSecret)) {
    throw new AppError(400, "Payment webhook signature verification failed.");
  }
  const eventId = request.get("x-razorpay-event-id");
  if (!eventId?.trim() || eventId.length > 200) throw new AppError(400, "A valid Razorpay webhook event ID is required.");
  const eventHash = crypto.createHash("sha256").update(request.rawBody).digest("hex");

  const event = request.body?.event;
  const refundEvent = typeof event === "string" && event.startsWith("refund.");
  const entity = refundEvent
    ? request.body?.payload?.refund?.entity
    : request.body?.payload?.payment?.entity;
  const transitions = {
    "payment.authorized": { status: "pending", allowed: ["created", "processing"], reason: "Payment authorization received by webhook." },
    "payment.captured": { status: "paid", allowed: ["created", "processing", "pending", "failed"], reason: "Payment capture confirmed by webhook." },
    "payment.failed": { status: "failed", allowed: ["created", "processing", "pending"], reason: "Payment failure confirmed by webhook." },
    "refund.processed": { status: "refunded", allowed: ["refund-pending"], reason: "Refund completion confirmed by webhook." },
    "refund.failed": { status: "paid", allowed: ["refund-pending"], reason: "Refund failure confirmed; original payment remains paid." },
  };
  const transition = transitions[event];
  if (!transition || !entity) return response.json({ received: true, ignored: true });

  const payment = await Payment.findOne({
    paymentMethod: "razorpay",
    ...(refundEvent ? { providerPaymentId: entity.payment_id } : { providerOrderId: entity.order_id }),
  });
  if (!payment) return response.json({ received: true, ignored: true });

  const expectedAmount = Math.round(payment.amount * 100);
  if (Number(entity.amount) !== expectedAmount || entity.currency !== payment.currency) {
    throw new AppError(400, "Webhook amount or currency does not match the payment record.");
  }
  if (event === "payment.captured" && entity.status !== "captured") return response.json({ received: true, ignored: true });
  if (event === "payment.authorized" && entity.status !== "authorized") return response.json({ received: true, ignored: true });
  if (event === "payment.failed" && entity.status !== "failed") return response.json({ received: true, ignored: true });
  if (event === "refund.processed" && entity.status !== "processed") return response.json({ received: true, ignored: true });
  if (event === "refund.failed" && entity.status !== "failed") return response.json({ received: true, ignored: true });

  const set = { status: transition.status };
  if (event === "payment.captured") {
    set.providerPaymentId = entity.id;
    set.verifiedAt = new Date();
    set.receiptNumber = payment.receiptNumber || `MB-${Date.now()}-${payment._id.toString().slice(-6).toUpperCase()}`;
  } else if (refundEvent) {
    set.providerRefundId = entity.id;
  } else if (event === "payment.failed") {
    set.failureReason = entity.error_description?.slice(0, 300) || "Payment was declined by the provider.";
  }
  const update = {
    $set: set,
    $push: { statusHistory: { status: transition.status, reason: transition.reason } },
    $addToSet: { webhookEventHashes: eventHash },
  };
  if (event === "payment.captured") {
    update.$unset = { activePaymentKey: 1, failureReason: 1 };
  } else if (event !== "payment.failed") {
    update.$unset = { failureReason: 1 };
  }
  const updatedPayment = await Payment.findOneAndUpdate(
    { _id: payment._id, status: { $in: transition.allowed }, webhookEventHashes: { $ne: eventHash } },
    update,
    { new: true, runValidators: true },
  );
  if (!updatedPayment) return response.json({ received: true, ignored: true });

  const appointmentPaymentStatus = transition.status === "pending" ? "processing" : transition.status;
  const appointmentFilter = { _id: payment.appointment };
  if (["pending", "failed"].includes(transition.status)) appointmentFilter.status = "confirmed";
  if (transition.status === "paid") appointmentFilter.status = { $nin: ["cancelled", "rejected", "no-show"] };
  await Appointment.updateOne(appointmentFilter, { $set: { paymentStatus: appointmentPaymentStatus } });

  const patient = await Patient.findById(payment.patient).select("user");
  if (patient?.user) {
    const notification = event === "refund.failed"
      ? { title: "Refund could not be completed", message: "Your original appointment payment remains paid." }
      : {
        pending: { title: "Payment pending", message: "Your payment is awaiting final confirmation." },
        paid: { title: "Payment received", message: "Your appointment payment has been confirmed." },
        failed: { title: "Payment failed", message: "Your payment could not be completed. You can retry or choose Cash at Hospital." },
        refunded: { title: "Payment refunded", message: "Your appointment payment has been refunded." },
      }[transition.status];
    await publishPaymentUpdate({
      io: request.app.locals.io,
      userId: patient.user,
      payment: updatedPayment,
      ...notification,
    });
  }
  if (event === "payment.captured") await sendPaymentConfirmationOnWhatsApp(payment.appointment);
  return response.json({ received: true });
}

export async function paymentsHandler2(request, response) {
  const payments = await Payment.find({ patient: request.patient._id })
    .sort({ createdAt: -1 })
    .limit(100)
    .populate({
      path: "appointment",
      select: "date slot status doctor",
      populate: {
        path: "doctor",
        select: "name speciality hospital",
        populate: { path: "hospital", select: "name" },
      },
    });
  return response.json({
    payments: payments.map((payment) => ({
      id: payment._id,
      amount: payment.amount,
      currency: payment.currency,
      paymentMethod: payment.paymentMethod,
      status: payment.status,
      createdAt: payment.createdAt,
      verifiedAt: payment.verifiedAt,
      collectedAt: payment.collectedAt,
      receiptNumber: payment.receiptNumber,
      appointment: payment.appointment ? {
        id: payment.appointment._id,
        date: payment.appointment.date,
        slot: payment.appointment.slot,
        status: payment.appointment.status,
        doctor: payment.appointment.doctor ? {
          name: payment.appointment.doctor.name,
          speciality: payment.appointment.doctor.speciality,
          hospital: payment.appointment.doctor.hospital?.name || "",
        } : null,
      } : null,
    })),
  });
}

export async function paymentsHandler3(request, response) {
  const appointment = await Appointment.findOne({ _id: request.body.appointmentId, patient: request.patient._id });
  if (!appointment) throw new AppError(404, "Appointment was not found.");
  if (appointment.status === "cancelled" || appointment.status === "completed") throw new AppError(400, "This appointment can’t be paid.");
  if (appointment.status !== "confirmed") throw new AppError(400, "Wait for the doctor to confirm this appointment before paying.");
  if (appointment.paymentStatus === "paid") throw new AppError(409, "This appointment has already been paid.");
  if (appointment.paymentMethod !== "razorpay") throw new AppError(400, "This appointment is set to Cash at Hospital.");
  if (appointment.amount <= 0) throw new AppError(400, "No online payment is due for this appointment.");
  const client = createRazorpayClient();
  const activePaymentKey = appointment._id.toString();
  let payment = await Payment.findOne({ activePaymentKey });
  if (payment) {
    if (payment.paymentMethod !== "razorpay") throw new AppError(409, "This appointment already has a cash payment pending at the hospital.");
    if (payment.providerOrderId && ["created", "processing", "pending", "failed"].includes(payment.status)) {
      if (payment.status === "failed") {
        const retriedPayment = await Payment.findOneAndUpdate(
          { _id: payment._id, status: "failed" },
          {
            $set: { status: "processing" },
            $unset: { failureReason: 1 },
            $push: { statusHistory: { status: "processing", changedBy: request.user._id, reason: "Patient retried the existing payment order." } },
          },
          { new: true, runValidators: true },
        );
        if (!retriedPayment) throw new AppError(409, "Payment status changed. Refresh and try again.");
        payment = retriedPayment;
        const retriedAppointment = await Appointment.updateOne(
          { _id: appointment._id, status: "confirmed", paymentStatus: { $in: ["failed", "processing"] } },
          { $set: { paymentStatus: "processing" } },
        );
        if (!retriedAppointment.matchedCount) throw new AppError(409, "This appointment is no longer available for payment.");
      }
      return response.json({
        order: { id: payment.providerOrderId, amount: Math.round(payment.amount * 100), currency: payment.currency },
        keyId: process.env.RAZORPAY_KEY_ID,
      });
    }
    throw new AppError(409, "A payment attempt is already being prepared. Please try again shortly.");
  }
  try {
    payment = await Payment.create({
      appointment: appointment._id,
      patient: request.patient._id,
      paymentMethod: "razorpay",
      provider: "razorpay",
      amount: appointment.amount,
      currency: "INR",
      status: "processing",
      activePaymentKey,
      statusHistory: [{ status: "processing", changedBy: request.user._id, reason: "Payment order requested." }],
    });
  } catch (error) {
    if (error.code !== 11000) throw error;
    const activePayment = await Payment.findOne({ activePaymentKey });
    if (activePayment?.providerOrderId && ["created", "processing", "pending"].includes(activePayment.status)) {
      return response.json({
        order: { id: activePayment.providerOrderId, amount: Math.round(activePayment.amount * 100), currency: activePayment.currency },
        keyId: process.env.RAZORPAY_KEY_ID,
      });
    }
    throw new AppError(409, "A payment attempt is already being prepared. Please try again shortly.");
  }
  const appointmentPayment = await Appointment.updateOne(
    { _id: appointment._id, status: "confirmed", paymentStatus: { $ne: "paid" } },
    { $set: { paymentStatus: "processing" } },
  );
  if (!appointmentPayment.matchedCount) {
    await Payment.findOneAndUpdate(
      { _id: payment._id, status: "processing" },
      {
        $set: { status: "cancelled", failureReason: "Appointment changed before payment checkout started." },
        $unset: { activePaymentKey: 1 },
        $push: { statusHistory: { status: "cancelled", changedBy: request.user._id, reason: "Appointment changed before payment checkout started." } },
      },
    );
    throw new AppError(409, "This appointment is no longer available for payment.");
  }
  let order;
  try {
    order = await client.orders.create({
      amount: Math.round(appointment.amount * 100),
      currency: "INR",
      receipt: `mb-${appointment._id.toString().slice(-20)}`,
      notes: { appointmentId: appointment._id.toString(), patientId: request.patient._id.toString() },
    });
  } catch (error) {
    await Payment.findOneAndUpdate(
      { _id: payment._id, status: "processing" },
      {
        $set: { status: "failed", failureReason: "The payment order could not be created." },
        $unset: { activePaymentKey: 1 },
        $push: { statusHistory: { status: "failed", changedBy: request.user._id, reason: "The payment provider rejected the order request." } },
      },
    );
    await Appointment.updateOne(
      { _id: appointment._id, status: "confirmed", paymentStatus: "processing" },
      { $set: { paymentStatus: "failed" } },
    );
    console.error("Razorpay order creation failed", { code: error?.error?.code || error?.code || "provider_error" });
    throw new AppError(502, "Online payment could not be started. You can retry or choose Cash at Hospital.");
  }
  const createdPayment = await Payment.findOneAndUpdate(
    { _id: payment._id, status: "processing" },
    {
      $set: { providerOrderId: order.id, status: "created" },
      $push: { statusHistory: { status: "created", changedBy: request.user._id, reason: "Payment order created." } },
    },
    { new: true, runValidators: true },
  );
  if (!createdPayment) throw new AppError(409, "The appointment changed while checkout was starting. Refresh and check your payment status.");
  return response.status(201).json({ order: { id: order.id, amount: order.amount, currency: order.currency }, keyId: process.env.RAZORPAY_KEY_ID });
}

export async function paymentsHandler4(request, response) {
  const appointment = await Appointment.findOne({ _id: request.body.appointmentId, patient: request.patient._id });
  if (!appointment) throw new AppError(404, "Appointment was not found.");
  const payment = await Payment.findOne({ appointment: appointment._id, patient: request.patient._id, providerOrderId: request.body.razorpay_order_id });
  if (!payment) throw new AppError(400, "This payment order is not valid for the appointment.");
  if (payment.paymentMethod !== "razorpay") throw new AppError(400, "This is not an online payment.");
  if (!["created", "processing", "failed", "paid"].includes(payment.status)) throw new AppError(409, "This payment attempt is no longer active.");
  const client = createRazorpayClient();
  const expected = crypto.createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
    .update(`${request.body.razorpay_order_id}|${request.body.razorpay_payment_id}`)
    .digest();
  const received = Buffer.from(request.body.razorpay_signature, "hex");
  if (expected.length !== received.length || !crypto.timingSafeEqual(expected, received)) throw new AppError(400, "Payment verification failed.");
  if (payment.status === "paid") {
    return response.json({
      payment: {
        id: payment._id,
        status: payment.status,
        receiptNumber: payment.receiptNumber,
        transactionId: payment.providerPaymentId,
      },
      appointmentId: appointment._id,
    });
  }
  let providerPayment;
  try {
    providerPayment = await client.payments.fetch(request.body.razorpay_payment_id);
  } catch (error) {
    console.error("Razorpay payment lookup failed", { code: error?.error?.code || error?.code || "provider_error" });
    throw new AppError(502, "Payment status could not be verified. Please retry in a moment.");
  }
  if (
    providerPayment.order_id !== request.body.razorpay_order_id
    || providerPayment.status !== "captured"
    || Number(providerPayment.amount) !== Math.round(payment.amount * 100)
    || providerPayment.currency !== payment.currency
  ) {
    throw new AppError(409, "The payment provider has not confirmed a captured payment.");
  }
  const paidPayment = await Payment.findOneAndUpdate(
    { _id: payment._id, status: { $in: ["created", "processing", "pending", "failed"] } },
    {
      $set: { providerPaymentId: request.body.razorpay_payment_id, status: "paid", verifiedAt: new Date(), receiptNumber: `MB-${Date.now()}-${payment._id.toString().slice(-6).toUpperCase()}` },
      $unset: { activePaymentKey: 1 },
      $push: { statusHistory: { status: "paid", changedBy: request.user._id, reason: "Provider signature and capture status verified." } },
    },
    { new: true, runValidators: true },
  );
  const savedPayment = paidPayment || await Payment.findById(payment._id);
  if (!savedPayment || savedPayment.status !== "paid") throw new AppError(409, "Payment status changed. Refresh your appointment and try again.");
  await Appointment.updateOne(
    { _id: appointment._id, patient: request.patient._id, status: { $nin: ["cancelled", "rejected", "no-show"] } },
    { $set: { paymentStatus: "paid" } },
  );
  if (paidPayment) {
    await publishPaymentUpdate({
      io: request.app.locals.io,
      userId: request.user._id,
      payment: savedPayment,
      title: "Payment received",
      message: "Your appointment payment has been confirmed.",
    });
    await sendPaymentConfirmationOnWhatsApp(appointment._id);
  }
  return response.json({
    payment: {
      id: savedPayment._id,
      status: savedPayment.status,
      receiptNumber: savedPayment.receiptNumber,
      transactionId: savedPayment.providerPaymentId,
    },
    appointmentId: appointment._id,
  });
}

export async function paymentsHandler5(request, response) {
  const appointment = await Appointment.findOne({ _id: request.body.appointmentId, patient: request.patient._id });
  if (!appointment) throw new AppError(404, "Appointment was not found.");
  const payment = await Payment.findOne({
    appointment: appointment._id,
    patient: request.patient._id,
    providerOrderId: request.body.razorpay_order_id,
    paymentMethod: "razorpay",
  });
  if (!payment) throw new AppError(400, "This payment order is not valid for the appointment.");
  if (payment.status === "paid") throw new AppError(409, "This payment has already been confirmed.");
  if (!["created", "processing", "pending", "failed"].includes(payment.status)) throw new AppError(409, "This payment attempt is no longer active.");
  let providerPayment;
  try {
    providerPayment = await createRazorpayClient().payments.fetch(request.body.razorpay_payment_id);
  } catch (error) {
    console.error("Razorpay failed-payment lookup failed", { code: error?.error?.code || error?.code || "provider_error" });
    throw new AppError(502, "Payment status could not be verified. Please retry in a moment.");
  }
  if (providerPayment.order_id !== payment.providerOrderId || providerPayment.status !== "failed") {
    throw new AppError(409, "The payment provider has not confirmed a failed payment.");
  }
  const reason = request.body.reason?.slice(0, 300) || "Payment was declined by the provider.";
  const failedPayment = await Payment.findOneAndUpdate(
    { _id: payment._id, status: { $in: ["created", "processing", "pending", "failed"] } },
    {
      $set: { status: "failed", failureReason: reason },
      $push: { statusHistory: { status: "failed", changedBy: request.user._id, reason } },
    },
    { new: true },
  );
  if (!failedPayment) throw new AppError(409, "Payment status changed. Refresh your appointment and try again.");
  await Appointment.updateOne(
    { _id: appointment._id, status: "confirmed", paymentStatus: "processing" },
    { $set: { paymentStatus: "failed" } },
  );
  await publishPaymentUpdate({
    io: request.app.locals.io,
    userId: request.user._id,
    payment: failedPayment,
    title: "Payment failed",
    message: "Your payment could not be completed. You can retry or choose Cash at Hospital.",
  });
  return response.json({ payment: { id: failedPayment._id, status: failedPayment.status } });
}

export async function paymentsHandler6(request, response) {
  const id = paymentIdSchema.safeParse(request.params.id);
  if (!id.success) throw new AppError(400, "A valid payment ID is required.");
  const payment = await Payment.findOne({ _id: id.data, patient: request.patient._id, status: "paid" })
    .populate({
      path: "appointment",
      select: "date slot status amount paymentMethod doctor hospital",
      populate: [{ path: "doctor", select: "name speciality hospital", populate: { path: "hospital", select: "name address" } }, { path: "hospital", select: "name address" }],
    });
  if (!payment) throw new AppError(404, "A paid receipt was not found.");
  return response.json({
    receipt: {
      number: payment.receiptNumber,
      transactionId: payment.providerPaymentId,
      amount: payment.amount,
      currency: payment.currency,
      method: payment.paymentMethod,
      paidAt: payment.verifiedAt || payment.collectedAt || payment.updatedAt,
      appointment: payment.appointment ? {
        id: payment.appointment._id,
        date: payment.appointment.date,
        slot: payment.appointment.slot,
        status: payment.appointment.status,
        doctor: payment.appointment.doctor?.name || "",
        speciality: payment.appointment.doctor?.speciality || "",
        hospital: payment.appointment.hospital?.name || payment.appointment.doctor?.hospital?.name || "",
      } : null,
    },
  });
}

export async function paymentsHandler7(request, response) {
  const id = paymentIdSchema.safeParse(request.params.id);
  if (!id.success) throw new AppError(400, "A valid payment ID is required.");
  const paymentSnapshot = await Payment.findById(id.data);
  if (!paymentSnapshot || paymentSnapshot.status !== "paid") throw new AppError(404, "A paid payment was not found.");
  const provider = paymentSnapshot.paymentMethod === "cash-at-hospital" ? null : createRazorpayClient();
  const payment = await Payment.findOneAndUpdate(
    { _id: id.data, status: "paid" },
    {
      $set: { status: "refund-pending" },
      $push: { statusHistory: { status: "refund-pending", changedBy: request.user._id, reason: request.body.reason } },
    },
    { new: true, runValidators: true },
  );
  if (!payment) throw new AppError(409, "This payment is already being refunded or has changed.");
  if (provider) {
    let refund;
    try {
      refund = await provider.payments.refund(payment.providerPaymentId, {
        amount: Math.round(payment.amount * 100),
        notes: { reason: request.body.reason.slice(0, 255), appointmentId: payment.appointment.toString() },
      });
    } catch (error) {
      console.error("Razorpay refund request failed", { code: error?.error?.code || error?.code || "provider_error" });
      await Appointment.updateOne({ _id: payment.appointment }, { $set: { paymentStatus: "refund-pending" } });
      await AuditLog.create({
        actor: request.user._id,
        action: "payment.refund_response_unconfirmed",
        resourceType: "Payment",
        resourceId: payment._id,
        metadata: { paymentMethod: payment.paymentMethod, reason: request.body.reason },
      });
      throw new AppError(502, "The refund response could not be confirmed. Its status remains pending; verify it with the payment provider before retrying.");
    }
    const status = refund.status === "processed" ? "refunded" : refund.status === "failed" ? "paid" : "refund-pending";
    const updatedPayment = await Payment.findOneAndUpdate(
      { _id: payment._id, status: "refund-pending", providerRefundId: { $exists: false } },
      {
        $set: { providerRefundId: refund.id, status },
        $push: { statusHistory: { status, changedBy: request.user._id, reason: request.body.reason } },
      },
      { new: true, runValidators: true },
    );
    if (!updatedPayment) {
      const currentPayment = await Payment.findById(payment._id);
      if (currentPayment?.providerRefundId !== refund.id || !["refund-pending", "refunded", "paid"].includes(currentPayment.status)) {
        throw new AppError(409, "The provider refund was submitted, but the payment record changed. Contact support.");
      }
      payment.status = currentPayment.status;
      payment.providerRefundId = currentPayment.providerRefundId;
    } else {
      payment.status = updatedPayment.status;
      payment.providerRefundId = updatedPayment.providerRefundId;
    }
  }
  const appointmentUpdate = await Appointment.updateOne({ _id: payment.appointment }, { $set: { paymentStatus: payment.status } });
  if (!appointmentUpdate.matchedCount) throw new AppError(404, "The payment was updated, but its appointment was not found.");
  await AuditLog.create({
    actor: request.user._id,
    action: "payment.refund_requested",
    resourceType: "Payment",
    resourceId: payment._id,
    metadata: { paymentMethod: payment.paymentMethod, reason: request.body.reason },
  });
  const patient = await Patient.findById(payment.patient).select("user");
  if (patient?.user) {
    await publishPaymentUpdate({
      io: request.app.locals.io,
      userId: patient.user,
      payment,
      title: payment.status === "refunded" ? "Payment refunded" : payment.status === "paid" ? "Refund failed" : "Refund requested",
      message: payment.status === "refunded"
        ? "Your appointment payment has been refunded."
        : payment.status === "paid"
          ? "Your refund could not be completed. The original payment remains paid."
          : "A refund has been requested for your appointment payment.",
    });
  }
  return response.json({ payment: { id: payment._id, status: payment.status } });
}

export async function paymentsHandler8(request, response) {
  const id = paymentIdSchema.safeParse(request.params.id);
  if (!id.success) throw new AppError(400, "A valid payment ID is required.");
  const payment = await Payment.findOneAndUpdate(
    { _id: id.data, paymentMethod: "cash-at-hospital", status: "refund-pending" },
    {
      $set: { status: "refunded" },
      $push: { statusHistory: { status: "refunded", changedBy: request.user._id, reason: request.body.reason } },
    },
    { new: true },
  );
  if (!payment) throw new AppError(404, "A cash refund awaiting confirmation was not found.");
  await Appointment.updateOne({ _id: payment.appointment }, { $set: { paymentStatus: "refunded" } });
  await AuditLog.create({
    actor: request.user._id,
    action: "payment.cash_refund_confirmed",
    resourceType: "Payment",
    resourceId: payment._id,
    metadata: { reason: request.body.reason },
  });
  const patient = await Patient.findById(payment.patient).select("user");
  if (patient?.user) {
    await publishPaymentUpdate({
      io: request.app.locals.io,
      userId: patient.user,
      payment,
      title: "Cash refund completed",
      message: "Your Cash at Hospital refund has been recorded.",
    });
  }
  return response.json({ payment: { id: payment._id, status: payment.status } });
}

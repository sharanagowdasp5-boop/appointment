import assert from "node:assert/strict";
import crypto from "node:crypto";
import test from "node:test";
import express from "express";
import { Appointment, Patient, Payment } from "../src/models/index.js";
import { errorHandler } from "../src/middleware/index.js";
import { verifyRazorpayWebhookSignature } from "../src/services/payment-provider.js";
import paymentsRouter from "../src/routes/payments.js";

const webhookSecret = "test-razorpay-webhook-secret";

function createWebhookApp() {
  const app = express();
  app.use(express.json({
    verify(request, _response, buffer) {
      if (request.originalUrl.split("?")[0] === "/api/payments/webhook") request.rawBody = Buffer.from(buffer);
    },
  }));
  app.use("/api/payments", paymentsRouter);
  app.use(errorHandler);
  return app;
}

function signedBody(body) {
  const rawBody = Buffer.from(JSON.stringify(body));
  const signature = crypto.createHmac("sha256", webhookSecret).update(rawBody).digest("hex");
  return { rawBody, signature };
}

async function startServer(app) {
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  return {
    server,
    close: () => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())),
  };
}

test("Razorpay webhook signatures are bound to the exact raw body", () => {
  const rawBody = Buffer.from('{"event":"payment.captured"}');
  const signature = crypto.createHmac("sha256", webhookSecret).update(rawBody).digest("hex");
  assert.equal(verifyRazorpayWebhookSignature(rawBody, signature, webhookSecret), true);
  assert.equal(verifyRazorpayWebhookSignature(Buffer.from('{"event":"payment.failed"}'), signature, webhookSecret), false);
  assert.equal(verifyRazorpayWebhookSignature(rawBody, "invalid", webhookSecret), false);
  assert.equal(verifyRazorpayWebhookSignature(rawBody, signature, ""), false);
});

test("webhook rejects an invalid signature before touching payment records", async (context) => {
  const previousSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
  process.env.RAZORPAY_WEBHOOK_SECRET = webhookSecret;
  context.after(() => {
    if (previousSecret === undefined) delete process.env.RAZORPAY_WEBHOOK_SECRET;
    else process.env.RAZORPAY_WEBHOOK_SECRET = previousSecret;
  });
  context.mock.method(Payment, "findOne", () => {
    assert.fail("Invalid signatures must not query payment records.");
  });
  const { server, close } = await startServer(createWebhookApp());
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/payments/webhook`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-razorpay-event-id": "evt_invalid",
        "x-razorpay-signature": "0".repeat(64),
      },
      body: JSON.stringify({ event: "payment.captured" }),
    });
    assert.equal(response.status, 400);
  } finally {
    await close();
  }
});

test("webhook requires Razorpay's event ID after signature verification", async (context) => {
  const previousSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
  process.env.RAZORPAY_WEBHOOK_SECRET = webhookSecret;
  context.after(() => {
    if (previousSecret === undefined) delete process.env.RAZORPAY_WEBHOOK_SECRET;
    else process.env.RAZORPAY_WEBHOOK_SECRET = previousSecret;
  });
  context.mock.method(Payment, "findOne", () => {
    assert.fail("A webhook without an event ID must not query payment records.");
  });
  const body = { event: "payment.captured" };
  const { rawBody, signature } = signedBody(body);
  const { server, close } = await startServer(createWebhookApp());
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/payments/webhook`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-razorpay-signature": signature },
      body: rawBody,
    });
    assert.equal(response.status, 400);
  } finally {
    await close();
  }
});

test("webhook does not accept a captured amount that differs from the stored appointment fee", async (context) => {
  const previousSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
  process.env.RAZORPAY_WEBHOOK_SECRET = webhookSecret;
  context.after(() => {
    if (previousSecret === undefined) delete process.env.RAZORPAY_WEBHOOK_SECRET;
    else process.env.RAZORPAY_WEBHOOK_SECRET = previousSecret;
  });
  context.mock.method(Payment, "findOne", async () => ({
    _id: "507f1f77bcf86cd799439039",
    appointment: "507f1f77bcf86cd79943903a",
    paymentMethod: "razorpay",
    providerOrderId: "order_test_mismatch",
    amount: 750,
    currency: "INR",
  }));
  context.mock.method(Payment, "findOneAndUpdate", () => {
    assert.fail("Amount mismatches must not update a payment.");
  });
  const { rawBody, signature } = signedBody({
    event: "payment.captured",
    payload: {
      payment: {
        entity: { id: "pay_test_mismatch", order_id: "order_test_mismatch", amount: 10000, currency: "INR", status: "captured" },
      },
    },
  });
  const { server, close } = await startServer(createWebhookApp());
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/payments/webhook`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-razorpay-event-id": "evt_amount_mismatch",
        "x-razorpay-signature": signature,
      },
      body: rawBody,
    });
    assert.equal(response.status, 400);
  } finally {
    await close();
  }
});

test("captured-payment webhooks update an appointment only once", async (context) => {
  const previousSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
  const previousWhatsAppSettings = Object.fromEntries([
    "WHATSAPP_ACCESS_TOKEN",
    "WHATSAPP_PHONE_NUMBER_ID",
    "WHATSAPP_TEMPLATE_NAME",
    "WHATSAPP_TEMPLATE_LANGUAGE",
    "WHATSAPP_GRAPH_API_VERSION",
  ].map((key) => [key, process.env[key]]));
  process.env.RAZORPAY_WEBHOOK_SECRET = webhookSecret;
  for (const key of Object.keys(previousWhatsAppSettings)) process.env[key] = "";
  context.after(() => {
    if (previousSecret === undefined) delete process.env.RAZORPAY_WEBHOOK_SECRET;
    else process.env.RAZORPAY_WEBHOOK_SECRET = previousSecret;
    for (const [key, value] of Object.entries(previousWhatsAppSettings)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  const payment = {
    _id: "507f1f77bcf86cd799439041",
    appointment: "507f1f77bcf86cd799439042",
    patient: "507f1f77bcf86cd799439043",
    paymentMethod: "razorpay",
    providerOrderId: "order_test_1",
    amount: 750,
    currency: "INR",
    status: "created",
  };
  const paymentUpdates = [];
  const appointmentUpdates = [];
  context.mock.method(Payment, "findOne", async () => payment);
  context.mock.method(Payment, "findOneAndUpdate", async (filter, update) => {
    paymentUpdates.push(filter);
    const eventHash = filter.webhookEventHashes.$ne;
    if (!filter.status.$in.includes(payment.status) || payment.webhookEventHashes?.includes(eventHash)) return null;
    Object.assign(payment, update.$set);
    for (const key of Object.keys(update.$unset || {})) delete payment[key];
    payment.webhookEventHashes = [...(payment.webhookEventHashes || []), update.$addToSet.webhookEventHashes];
    return { ...payment };
  });
  context.mock.method(Appointment, "updateOne", async (filter, update) => {
    appointmentUpdates.push({ filter, update });
    return { matchedCount: 1 };
  });
  context.mock.method(Patient, "findById", () => ({ select: async () => null }));

  const body = {
    event: "payment.captured",
    payload: {
      payment: {
        entity: {
          id: "pay_test_1",
          order_id: "order_test_1",
          amount: 75000,
          currency: "INR",
          status: "captured",
        },
      },
    },
  };
  const { rawBody, signature } = signedBody(body);
  const { server, close } = await startServer(createWebhookApp());
  try {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const response = await fetch(`http://127.0.0.1:${server.address().port}/api/payments/webhook`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-razorpay-event-id": attempt === 0 ? "evt_capture_1" : "evt_replay_capture_1",
          "x-razorpay-signature": signature,
        },
        body: rawBody,
      });
      assert.equal(response.status, 200);
      assert.equal((await response.json()).received, true);
    }
    assert.equal(payment.status, "paid");
    assert.equal(payment.providerPaymentId, "pay_test_1");
    assert.equal(paymentUpdates.length, 2);
    assert.equal(appointmentUpdates.length, 1);
    assert.equal(appointmentUpdates[0].update.$set.paymentStatus, "paid");
  } finally {
    await close();
  }
});

test("authorized and failed payment webhooks keep payment and appointment states in sync", async (context) => {
  const previousSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
  process.env.RAZORPAY_WEBHOOK_SECRET = webhookSecret;
  context.after(() => {
    if (previousSecret === undefined) delete process.env.RAZORPAY_WEBHOOK_SECRET;
    else process.env.RAZORPAY_WEBHOOK_SECRET = previousSecret;
  });

  const payment = {
    _id: "507f1f77bcf86cd799439046",
    appointment: "507f1f77bcf86cd799439047",
    patient: "507f1f77bcf86cd799439048",
    paymentMethod: "razorpay",
    providerOrderId: "order_test_3",
    amount: 500,
    currency: "INR",
    status: "created",
  };
  const appointmentStatuses = [];
  context.mock.method(Payment, "findOne", async () => payment);
  context.mock.method(Payment, "findOneAndUpdate", async (filter, update) => {
    const eventHash = filter.webhookEventHashes.$ne;
    if (!filter.status.$in.includes(payment.status) || payment.webhookEventHashes?.includes(eventHash)) return null;
    Object.assign(payment, update.$set);
    for (const key of Object.keys(update.$unset || {})) delete payment[key];
    payment.webhookEventHashes = [...(payment.webhookEventHashes || []), update.$addToSet.webhookEventHashes];
    return { ...payment };
  });
  context.mock.method(Appointment, "updateOne", async (_filter, update) => {
    appointmentStatuses.push(update.$set.paymentStatus);
    return { matchedCount: 1 };
  });
  context.mock.method(Patient, "findById", () => ({ select: async () => null }));

  const { server, close } = await startServer(createWebhookApp());
  try {
    for (const [event, status] of [["payment.authorized", "authorized"], ["payment.failed", "failed"]]) {
      const { rawBody, signature } = signedBody({
        event,
        payload: {
          payment: {
            entity: {
              id: "pay_test_3",
              order_id: "order_test_3",
              amount: 50000,
              currency: "INR",
              status,
            },
          },
        },
      });
      const response = await fetch(`http://127.0.0.1:${server.address().port}/api/payments/webhook`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-razorpay-event-id": event === "payment.authorized" ? "evt_authorized_3" : "evt_failed_3",
          "x-razorpay-signature": signature,
        },
        body: rawBody,
      });
      assert.equal(response.status, 200);
    }
    assert.equal(payment.status, "failed");
    assert.deepEqual(appointmentStatuses, ["processing", "failed"]);
    payment.status = "processing";
    const { rawBody, signature } = signedBody({
      event: "payment.failed",
      payload: {
        payment: {
          entity: {
            id: "pay_test_3",
            order_id: "order_test_3",
            amount: 50000,
            currency: "INR",
            status: "failed",
          },
        },
      },
    });
    const duplicateResponse = await fetch(`http://127.0.0.1:${server.address().port}/api/payments/webhook`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-razorpay-event-id": "evt_failed_replay_3",
        "x-razorpay-signature": signature,
      },
      body: rawBody,
    });
    assert.equal(duplicateResponse.status, 200);
    assert.equal(payment.status, "processing");
    assert.deepEqual(appointmentStatuses, ["processing", "failed"]);
  } finally {
    await close();
  }
});

test("processed-refund webhooks transition only a pending refund", async (context) => {
  const previousSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
  process.env.RAZORPAY_WEBHOOK_SECRET = webhookSecret;
  context.after(() => {
    if (previousSecret === undefined) delete process.env.RAZORPAY_WEBHOOK_SECRET;
    else process.env.RAZORPAY_WEBHOOK_SECRET = previousSecret;
  });

  const payment = {
    _id: "507f1f77bcf86cd799439051",
    appointment: "507f1f77bcf86cd799439052",
    patient: "507f1f77bcf86cd799439053",
    paymentMethod: "razorpay",
    providerPaymentId: "pay_test_2",
    amount: 1200,
    currency: "INR",
    status: "refund-pending",
  };
  context.mock.method(Payment, "findOne", async () => payment);
  context.mock.method(Payment, "findOneAndUpdate", async (filter, update) => {
    const eventHash = filter.webhookEventHashes.$ne;
    if (!filter.status.$in.includes(payment.status) || payment.webhookEventHashes?.includes(eventHash)) return null;
    Object.assign(payment, update.$set);
    payment.webhookEventHashes = [...(payment.webhookEventHashes || []), update.$addToSet.webhookEventHashes];
    return { ...payment };
  });
  context.mock.method(Appointment, "updateOne", async (_filter, update) => {
    assert.equal(update.$set.paymentStatus, "refunded");
    return { matchedCount: 1 };
  });
  context.mock.method(Patient, "findById", () => ({ select: async () => null }));

  const { rawBody, signature } = signedBody({
    event: "refund.processed",
    payload: {
      refund: {
        entity: { id: "rfnd_test_2", payment_id: "pay_test_2", amount: 120000, currency: "INR", status: "processed" },
      },
    },
  });
  const { server, close } = await startServer(createWebhookApp());
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/payments/webhook`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-razorpay-event-id": "evt_refund_2",
        "x-razorpay-signature": signature,
      },
      body: rawBody,
    });
    assert.equal(response.status, 200);
    assert.equal(payment.status, "refunded");
    assert.equal(payment.providerRefundId, "rfnd_test_2");
  } finally {
    await close();
  }
});

import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import jwt from "jsonwebtoken";
import { Payment, Patient, User } from "../src/models/index.js";
import { errorHandler } from "../src/middleware/index.js";
import paymentsRouter from "../src/routes/payments.js";

test("patient payment history is scoped to the signed-in patient and omits provider identifiers", async (context) => {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = "test-patient-payment-history-secret";
  context.after(() => {
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });

  const userId = "507f1f77bcf86cd799439011";
  const patientId = "507f1f77bcf86cd799439012";
  let queriedFilter;
  context.mock.method(User, "findById", async (id) => ({ _id: id, role: "patient", isActive: true }));
  context.mock.method(Patient, "findOne", async () => ({ _id: patientId, user: userId }));
  context.mock.method(Payment, "find", (filter) => {
    queriedFilter = filter;
    return {
      sort() { return this; },
      limit() { return this; },
      populate() {
        return Promise.resolve([{
          _id: "507f1f77bcf86cd799439013",
          amount: 750,
          currency: "INR",
          status: "paid",
          createdAt: new Date("2026-12-05T00:00:00Z"),
          providerOrderId: "private-order-id",
          providerPaymentId: "private-payment-id",
          appointment: {
            _id: "507f1f77bcf86cd799439014",
            date: new Date("2026-12-10T00:00:00Z"),
            slot: "10:00",
            status: "confirmed",
            doctor: { name: "Dr. Example", speciality: "Cardiology", hospital: { name: "Care Center" } },
          },
        }]);
      },
    };
  });

  const app = express();
  app.use("/api/payments", paymentsRouter);
  app.use(errorHandler);
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/payments/me`, {
      headers: { authorization: `Bearer ${jwt.sign({ sub: userId }, process.env.JWT_SECRET)}` },
    });
    assert.equal(response.status, 200);
    assert.deepEqual(queriedFilter, { patient: patientId });
    const body = await response.json();
    assert.equal(body.payments[0].appointment.doctor.hospital, "Care Center");
    assert.equal(body.payments[0].amount, 750);
    assert.equal(JSON.stringify(body).includes("private-order-id"), false);
    assert.equal(JSON.stringify(body).includes("private-payment-id"), false);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test("payment options keep checkout unavailable when backend credentials are absent", async (context) => {
  const previous = {
    JWT_SECRET: process.env.JWT_SECRET,
    RAZORPAY_KEY_ID: process.env.RAZORPAY_KEY_ID,
    RAZORPAY_KEY_SECRET: process.env.RAZORPAY_KEY_SECRET,
  };
  process.env.JWT_SECRET = "test-payment-options-secret";
  delete process.env.RAZORPAY_KEY_ID;
  delete process.env.RAZORPAY_KEY_SECRET;
  context.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  const userId = "507f1f77bcf86cd799439021";
  context.mock.method(User, "findById", async (id) => ({ _id: id, role: "patient", isActive: true }));
  context.mock.method(Patient, "findOne", async () => ({ _id: "507f1f77bcf86cd799439022", user: userId }));
  const app = express();
  app.use("/api/payments", paymentsRouter);
  app.use(errorHandler);
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/payments/options`, {
      headers: { authorization: `Bearer ${jwt.sign({ sub: userId }, process.env.JWT_SECRET)}` },
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { methods: { razorpay: false, cashAtHospital: true } });
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test("payment options enable Test Mode without exposing the Razorpay secret", async (context) => {
  const previous = {
    JWT_SECRET: process.env.JWT_SECRET,
    RAZORPAY_KEY_ID: process.env.RAZORPAY_KEY_ID,
    RAZORPAY_KEY_SECRET: process.env.RAZORPAY_KEY_SECRET,
  };
  process.env.JWT_SECRET = "test-payment-options-enabled-secret";
  process.env.RAZORPAY_KEY_ID = "rzp_test_public";
  process.env.RAZORPAY_KEY_SECRET = "test-secret-must-stay-private";
  context.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  const userId = "507f1f77bcf86cd799439024";
  context.mock.method(User, "findById", async (id) => ({ _id: id, role: "patient", isActive: true }));
  context.mock.method(Patient, "findOne", async () => ({ _id: "507f1f77bcf86cd799439025", user: userId }));
  const app = express();
  app.use("/api/payments", paymentsRouter);
  app.use(errorHandler);
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/payments/options`, {
      headers: { authorization: `Bearer ${jwt.sign({ sub: userId }, process.env.JWT_SECRET)}` },
    });
    assert.equal(response.status, 200);
    const body = await response.text();
    assert.deepEqual(JSON.parse(body), { methods: { razorpay: true, cashAtHospital: true } });
    assert.equal(body.includes(process.env.RAZORPAY_KEY_SECRET), false);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test("receipt lookup includes the authenticated patient and paid status in its query", async (context) => {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = "test-payment-receipt-ownership-secret";
  context.after(() => {
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });
  const userId = "507f1f77bcf86cd799439031";
  const patientId = "507f1f77bcf86cd799439032";
  let filter;
  context.mock.method(User, "findById", async (id) => ({ _id: id, role: "patient", isActive: true }));
  context.mock.method(Patient, "findOne", async () => ({ _id: patientId, user: userId }));
  context.mock.method(Payment, "findOne", (query) => {
    filter = query;
    return { populate: async () => null };
  });
  const app = express();
  app.use("/api/payments", paymentsRouter);
  app.use(errorHandler);
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  try {
    const paymentId = "507f1f77bcf86cd799439033";
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/payments/${paymentId}/receipt`, {
      headers: { authorization: `Bearer ${jwt.sign({ sub: userId }, process.env.JWT_SECRET)}` },
    });
    assert.equal(response.status, 404);
    assert.deepEqual(filter, { _id: paymentId, patient: patientId, status: "paid" });
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test("paid receipt exposes the provider transaction ID only to its owning patient", async (context) => {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = "test-payment-receipt-details-secret";
  context.after(() => {
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });
  const userId = "507f1f77bcf86cd799439061";
  const patientId = "507f1f77bcf86cd799439062";
  const paymentId = "507f1f77bcf86cd799439063";
  context.mock.method(User, "findById", async (id) => ({ _id: id, role: "patient", isActive: true }));
  context.mock.method(Patient, "findOne", async () => ({ _id: patientId, user: userId }));
  context.mock.method(Payment, "findOne", (filter) => {
    assert.deepEqual(filter, { _id: paymentId, patient: patientId, status: "paid" });
    return {
      populate: async () => ({
        receiptNumber: "MB-20261205-ABC123",
        providerPaymentId: "pay_test_receipt",
        amount: 750,
        currency: "INR",
        paymentMethod: "razorpay",
        verifiedAt: new Date("2026-12-05T00:00:00Z"),
        appointment: null,
      }),
    };
  });
  const app = express();
  app.use("/api/payments", paymentsRouter);
  app.use(errorHandler);
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/payments/${paymentId}/receipt`, {
      headers: { authorization: `Bearer ${jwt.sign({ sub: userId }, process.env.JWT_SECRET)}` },
    });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.receipt.transactionId, "pay_test_receipt");
    assert.equal(body.receipt.number, "MB-20261205-ABC123");
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

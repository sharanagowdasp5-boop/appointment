import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import jwt from "jsonwebtoken";
import { Appointment, AuditLog, Patient, Payment, RolePermissionPolicy, User } from "../src/models/index.js";
import { errorHandler } from "../src/middleware/index.js";
import { adminRouter } from "../src/routes/management.js";

test("reception can record cash only for a confirmed appointment and persists the receipt", async (context) => {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = "test-cash-collection-secret";
  context.after(() => {
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });
  const userId = "507f1f77bcf86cd799439041";
  const hospitalId = "507f1f77bcf86cd799439045";
  const paymentId = "507f1f77bcf86cd799439042";
  const appointmentId = "507f1f77bcf86cd799439043";
  let appointmentPaymentStatus;
  let collectedFilter;
  let collectedUpdate;
  context.mock.method(User, "findById", async (id) => ({ _id: id, role: "receptionist", hospital: hospitalId, isActive: true }));
  context.mock.method(RolePermissionPolicy, "findOne", () => ({ select: () => ({ lean: async () => null }) }));
  context.mock.method(Payment, "findOne", async () => ({
    _id: paymentId,
    appointment: appointmentId,
    patient: "507f1f77bcf86cd799439044",
    amount: 750,
    currency: "INR",
  }));
  context.mock.method(Appointment, "findById", () => ({ select: async () => ({ status: "confirmed", hospital: hospitalId }) }));
  context.mock.method(Payment, "findOneAndUpdate", async (filter, update) => {
    collectedFilter = filter;
    collectedUpdate = update;
    return {
      _id: paymentId,
      appointment: appointmentId,
      patient: "507f1f77bcf86cd799439044",
      amount: 750,
      currency: "INR",
      status: "paid",
      receiptNumber: update.$set.receiptNumber,
    };
  });
  context.mock.method(Appointment, "findByIdAndUpdate", async (_id, update) => {
    appointmentPaymentStatus = update.$set.paymentStatus;
    return { _id: appointmentId };
  });
  context.mock.method(Patient, "findById", () => ({ select: async () => null }));
  context.mock.method(AuditLog, "create", async (entry) => entry);
  const app = express();
  app.use(express.json());
  app.use("/api/admin", adminRouter);
  app.use(errorHandler);
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/admin/payments/${paymentId}/cash-collected`, {
      method: "PATCH",
      headers: { authorization: `Bearer ${jwt.sign({ sub: userId }, process.env.JWT_SECRET) }` },
    });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.payment.status, "paid");
    assert.match(result.payment.receiptNumber, /^MB-\d+-[A-F\d]{6}$/);
    assert.equal(collectedFilter.status, "pending");
    assert.equal(collectedUpdate.$set.status, "paid");
    assert.equal(appointmentPaymentStatus, "paid");
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

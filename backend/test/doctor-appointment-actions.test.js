import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import jwt from "jsonwebtoken";
import { Appointment, Doctor, User } from "../src/models/index.js";
import { errorHandler } from "../src/middleware/index.js";
import appointmentsRouter from "../src/routes/appointments.js";

test("doctor cancellation requires a reason and both appointment actions are doctor-scoped", async (context) => {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = "test-doctor-appointment-secret";
  context.after(() => {
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });

  const doctorUserId = "507f1f77bcf86cd799439011";
  const doctorId = "507f1f77bcf86cd799439013";
  let appointmentFilter;
  context.mock.method(User, "findById", async (id) => ({ _id: id, role: "doctor", isActive: true }));
  context.mock.method(Doctor, "findOne", () => ({ populate: async () => ({ _id: doctorId, approvalStatus: "approved" }) }));
  context.mock.method(Appointment, "findOne", async (filter) => {
    appointmentFilter = filter;
    return null;
  });

  const app = express();
  app.use(express.json());
  app.use("/api/appointments", appointmentsRouter);
  app.use(errorHandler);
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });

  try {
    const baseUrl = `http://127.0.0.1:${server.address().port}/api/appointments/507f1f77bcf86cd799439014`;
    const headers = {
      authorization: `Bearer ${jwt.sign({ sub: doctorUserId }, process.env.JWT_SECRET)}`,
      "content-type": "application/json",
    };
    const missingReason = await fetch(`${baseUrl}/cancel`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({}),
    });
    assert.equal(missingReason.status, 400);
    assert.equal(appointmentFilter, undefined);

    const cancellation = await fetch(`${baseUrl}/cancel`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ reason: "Schedule change" }),
    });
    assert.equal(cancellation.status, 404);
    assert.equal(appointmentFilter.doctor, doctorId);

    const reschedule = await fetch(`${baseUrl}/reschedule`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ date: "2027-01-03", slot: "10:00" }),
    });
    assert.equal(reschedule.status, 404);
    assert.equal(appointmentFilter.doctor, doctorId);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

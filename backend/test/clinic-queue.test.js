import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import jwt from "jsonwebtoken";
import { Appointment, ClinicQueue, Doctor, Patient, User } from "../src/models/index.js";
import { errorHandler } from "../src/middleware/index.js";
import appointmentsRouter from "../src/routes/appointments.js";
import { allocateQueueToken, buildQueueSnapshot } from "../src/services/clinic-queue.js";
import { hospitalClock } from "../src/helpers/time.js";

test("queue tokens remain unique when concurrent daily-counter upserts race", async (context) => {
  const doctorId = "507f1f77bcf86cd799439011";
  const date = new Date("2026-04-04T00:00:00.000Z");
  let queueExists = false;
  let lastToken = 0;
  context.mock.method(ClinicQueue, "findOneAndUpdate", async (_filter, update, options = {}) => {
    if (options.upsert) {
      await Promise.resolve();
      if (queueExists) {
        const error = new Error("duplicate queue key");
        error.code = 11000;
        throw error;
      }
      queueExists = true;
    }
    lastToken += update.$inc.lastToken;
    return { lastToken };
  });

  const tokens = await Promise.all([
    allocateQueueToken(doctorId, date),
    allocateQueueToken(doctorId, date),
  ]);
  assert.deepEqual(tokens.sort((first, second) => first - second), [1, 2]);
});

test("queue ordering gives the current patient precedence and triage priority, with checked-in wait estimates", () => {
  const date = new Date("2026-04-04T00:00:00.000Z");
  const appointments = [
    { _id: "normal", queueToken: 1, priority: "normal", status: "checked-in", slot: "09:00", patient: { user: { _id: "p1", name: "Normal" } } },
    { _id: "urgent", queueToken: 2, priority: "urgent", status: "checked-in", slot: "11:00", patient: { user: { _id: "p2", name: "Urgent" } } },
    { _id: "emergency", queueToken: 3, priority: "emergency", status: "checked-in", slot: "12:00", patient: { user: { _id: "p3", name: "Emergency" } } },
    { _id: "current", queueToken: 4, priority: "normal", status: "in-consultation", slot: "09:30", patient: { user: { _id: "p4", name: "Current" } } },
    { _id: "unarrived", queueToken: 5, priority: "normal", status: "confirmed", slot: "10:00", patient: { user: { _id: "p5", name: "Unarrived" } } },
  ];

  const queue = buildQueueSnapshot(appointments, { isPaused: false }, 12, date);
  assert.deepEqual(queue.appointments.map((item) => item.appointmentId), ["current", "emergency", "urgent", "normal", "unarrived"]);
  assert.equal(queue.currentServing.queueToken, 4);
  assert.equal(queue.appointments.find((item) => item.appointmentId === "urgent").patientsAhead, 2);
  assert.equal(queue.appointments.find((item) => item.appointmentId === "urgent").estimatedWaitMinutes, 24);
  assert.equal(queue.appointments.find((item) => item.appointmentId === "unarrived").patientsAhead, 4);
  assert.equal(queue.waitingCount, 3);

  const pausedQueue = buildQueueSnapshot(appointments, { isPaused: true }, 12, date);
  assert.equal(pausedQueue.appointments.find((item) => item.appointmentId === "urgent").estimatedWaitMinutes, null);
});

test("patient queue tracking returns only the signed-in patient's appointment", async (context) => {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = "test-clinic-queue-secret";
  context.after(() => {
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });

  const patientUserId = "507f1f77bcf86cd799439011";
  const otherUserId = "507f1f77bcf86cd799439012";
  const patientId = "507f1f77bcf86cd799439013";
  const otherPatientId = "507f1f77bcf86cd799439014";
  const doctorId = "507f1f77bcf86cd799439015";
  const appointmentId = "507f1f77bcf86cd799439016";
  const date = new Date(`${hospitalClock("Asia/Kolkata").date}T00:00:00.000Z`);
  const appointment = {
    _id: appointmentId,
    patient: patientId,
    doctor: doctorId,
    date,
    slot: "00:01",
    status: "checked-in",
    priority: "normal",
    queueToken: 7,
    visitType: "in-person",
  };

  context.mock.method(User, "findById", async (id) => ({
    _id: id,
    role: "patient",
    isActive: true,
    tokenVersion: 0,
  }));
  context.mock.method(Patient, "findOne", async ({ user }) => ({
    _id: String(user) === patientUserId ? patientId : otherPatientId,
    user,
  }));
  context.mock.method(Appointment, "findOne", async (filter) => (
    String(filter._id) === appointmentId && String(filter.patient) === patientId ? appointment : null
  ));
  context.mock.method(Appointment, "find", (filter) => {
    const rows = filter.$or ? [] : [{
      ...appointment,
      patient: { user: { _id: patientUserId, name: "Clinic Patient" } },
    }];
    return {
      sort() { return this; },
      select() { return this; },
      populate() { return this; },
      then(resolve, reject) { return Promise.resolve(rows).then(resolve, reject); },
    };
  });
  context.mock.method(ClinicQueue, "findOne", async () => ({ isPaused: false }));
  context.mock.method(Doctor, "findById", () => ({
    select: async () => ({ averageConsultationMinutes: 12 }),
  }));

  const app = express();
  app.use(express.json());
  app.locals.io = { to: () => ({ emit() {} }) };
  app.use("/api/appointments", appointmentsRouter);
  app.use(errorHandler);
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });

  try {
    const url = `http://127.0.0.1:${server.address().port}/api/appointments/${appointmentId}/queue`;
    const ownResponse = await fetch(url, {
      headers: { authorization: `Bearer ${jwt.sign({ sub: patientUserId }, process.env.JWT_SECRET)}` },
    });
    const ownResult = await ownResponse.json();
    assert.equal(ownResponse.status, 200);
    assert.equal(ownResult.queue.queueToken, 7);
    assert.equal(ownResult.queue.patientsAhead, 0);
    assert.equal(ownResult.queue.estimatedWaitMinutes, 0);
    assert.equal("patientUserId" in ownResult.queue, false);

    const otherResponse = await fetch(url, {
      headers: { authorization: `Bearer ${jwt.sign({ sub: otherUserId }, process.env.JWT_SECRET)}` },
    });
    assert.equal(otherResponse.status, 404);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

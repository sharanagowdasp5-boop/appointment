import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import jwt from "jsonwebtoken";
import { Appointment, ClinicQueue, Doctor, DoctorAvailability, Notification, Patient, Payment, User } from "../src/models/index.js";
import { errorHandler } from "../src/middleware/index.js";
import appointmentsRouter from "../src/routes/appointments.js";
import { hospitalClock } from "../src/helpers/time.js";

test("doctor appointment transitions are atomic, audited, notified, and terminal states cannot restart", async (context) => {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = "test-appointment-workflow-secret";
  context.after(() => {
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });

  const doctorUserId = "507f1f77bcf86cd799439011";
  const doctorId = "507f1f77bcf86cd799439013";
  const patientId = "507f1f77bcf86cd799439015";
  const patientUserId = "507f1f77bcf86cd799439016";
  const visitId = "507f1f77bcf86cd799439014";
  const noShowId = "507f1f77bcf86cd799439017";
  const cancellationId = "507f1f77bcf86cd799439018";
  const rescheduleId = "507f1f77bcf86cd799439020";
  const today = hospitalClock("Asia/Kolkata").date;
  const yesterday = new Date(`${today}T00:00:00.000Z`);
  yesterday.setUTCDate(yesterday.getUTCDate() - 1);
  const tomorrow = new Date(`${today}T00:00:00.000Z`);
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  const toDate = (value) => value instanceof Date ? value : new Date(`${value}T00:00:00.000Z`);
  const makeAppointment = (id, status, date, slot = "10:00") => ({
    _id: id,
    doctor: doctorId,
    patient: patientId,
    status,
    visitType: "in-person",
    date: toDate(date),
    slot,
    paymentStatus: "unpaid",
    activeSlotKey: `${doctorId}:${toDate(date).toISOString().slice(0, 10)}:${slot}`,
    statusHistory: [],
  });
  const appointments = new Map([
    [visitId, makeAppointment(visitId, "pending", today)],
    [noShowId, makeAppointment(noShowId, "confirmed", yesterday)],
    [cancellationId, makeAppointment(cancellationId, "confirmed", tomorrow)],
    [rescheduleId, makeAppointment(rescheduleId, "confirmed", tomorrow, "09:00")],
  ]);
  const notificationRows = [];
  const emitted = [];
  const releasedSlots = [];
  const queueStates = new Map();
  const queueKey = (filter) => `${String(filter.doctor)}:${filter.date.toISOString().slice(0, 10)}`;
  const doctorProfile = { _id: doctorId, approvalStatus: "approved", isActive: true, hospital: { timeZone: "Asia/Kolkata" } };
  context.mock.method(User, "findById", async (id) => ({ _id: id, role: "doctor", isActive: true }));
  context.mock.method(Doctor, "findOne", () => ({ populate: async () => doctorProfile }));
  context.mock.method(Doctor, "findById", () => ({ select: async () => ({ user: doctorUserId }) }));
  context.mock.method(Patient, "findById", () => ({ select: async () => ({ user: patientUserId }) }));
  context.mock.method(Notification, "insertMany", async (rows) => { notificationRows.push(...rows); });
  context.mock.method(DoctorAvailability, "updateOne", async (filter) => { releasedSlots.push(filter); return { modifiedCount: 1 }; });
  context.mock.method(DoctorAvailability, "findOneAndUpdate", async () => ({ _id: "availability" }));
  context.mock.method(Payment, "updateMany", async () => ({ modifiedCount: 0 }));
  context.mock.method(Appointment, "updateOne", async (filter, update) => {
    const appointment = appointments.get(String(filter._id));
    if (appointment && update.$set?.queueToken) {
      appointment.queueToken = update.$set.queueToken;
      return { matchedCount: 1, modifiedCount: 1 };
    }
    if (appointment && update.$set?.queueApproachingNotifiedAt) {
      if (appointment.queueApproachingNotifiedAt) return { matchedCount: 0, modifiedCount: 0 };
      appointment.queueApproachingNotifiedAt = update.$set.queueApproachingNotifiedAt;
      return { matchedCount: 1, modifiedCount: 1 };
    }
    if (appointment && filter.paymentStatus?.$in?.includes(appointment.paymentStatus)) Object.assign(appointment, update.$set);
    return { matchedCount: appointment ? 1 : 0 };
  });
  context.mock.method(Appointment, "find", (filter) => {
    let rows = [...appointments.values()].filter((appointment) => (
      String(appointment.doctor) === String(filter.doctor)
      && appointment.date.valueOf() === filter.date.valueOf()
      && filter.status.$in.includes(appointment.status)
    ));
    if (filter.$or) rows = rows.filter((appointment) => appointment.queueToken == null);
    if (filter.$or) rows = rows.map(({ _id }) => ({ _id }));
    else rows = rows.map((appointment) => ({
      ...appointment,
      patient: { user: { _id: patientUserId, name: "Example Patient" } },
    }));
    return {
      sort() { return this; },
      select() { return this; },
      populate() { return this; },
      then(resolve, reject) { return Promise.resolve(rows).then(resolve, reject); },
    };
  });
  context.mock.method(ClinicQueue, "findOne", async (filter) => queueStates.get(queueKey(filter)) || null);
  context.mock.method(ClinicQueue, "findOneAndUpdate", async (filter, update, options = {}) => {
    const key = queueKey(filter);
    let queue = queueStates.get(key);
    if (!queue && options.upsert) {
      queue = { isPaused: false, currentAppointment: null, lastToken: 0 };
      queueStates.set(key, queue);
    }
    if (!queue) return null;
    if (update.$inc?.lastToken) queue.lastToken += update.$inc.lastToken;
    if (update.$set?.isPaused !== undefined) queue.isPaused = update.$set.isPaused;
    if (update.$set?.currentAppointment !== undefined) {
      if (filter.currentAppointment === null && queue.currentAppointment !== null) return null;
      if (filter.isPaused?.$ne === true && queue.isPaused) return null;
      queue.currentAppointment = update.$set.currentAppointment;
    }
    return { ...queue };
  });
  context.mock.method(ClinicQueue, "updateOne", async (filter, update) => {
    const queue = queueStates.get(queueKey(filter));
    if (queue && String(queue.currentAppointment) === String(filter.currentAppointment)) {
      queue.currentAppointment = update.$set.currentAppointment;
      return { modifiedCount: 1 };
    }
    return { modifiedCount: 0 };
  });
  context.mock.method(Appointment, "findOne", async (filter) => {
    const appointment = appointments.get(String(filter._id));
    if (!appointment) return null;
    if (filter.doctor && String(filter.doctor) !== String(appointment.doctor)) return null;
    if (filter.status && typeof filter.status === "string" && appointment.status !== filter.status) return null;
    if (filter.status?.$in && !filter.status.$in.includes(appointment.status)) return null;
    return appointment;
  });
  context.mock.method(Appointment, "findOneAndUpdate", async (filter, update) => {
    const appointment = appointments.get(String(filter._id));
    if (!appointment || appointment.status !== filter.status) return null;
    if (filter.date && appointment.date.valueOf() !== filter.date.valueOf()) return null;
    if (filter.slot && appointment.slot !== filter.slot) return null;
    Object.assign(appointment, update.$set);
    if (update.$unset?.activeSlotKey) delete appointment.activeSlotKey;
    if (update.$push?.statusHistory) appointment.statusHistory.push(update.$push.statusHistory);
    return appointment;
  });
  context.mock.method(Appointment, "findById", (id) => ({ populate: async () => appointments.get(String(id)) }));

  const app = express();
  app.use(express.json());
  app.locals.io = { to: (room) => ({ emit: (name, payload) => emitted.push({ room, name, payload }) }) };
  app.use("/api/appointments", appointmentsRouter);
  app.use(errorHandler);
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });

  try {
    const base = `http://127.0.0.1:${server.address().port}/api/appointments`;
    const headers = {
      authorization: `Bearer ${jwt.sign({ sub: doctorUserId }, process.env.JWT_SECRET)}`,
      "content-type": "application/json",
    };
    const status = (id, body) => fetch(`${base}/${id}/status`, { method: "PATCH", headers, body: JSON.stringify(body) });

    const declineWithoutReason = await status(visitId, { status: "rejected" });
    assert.equal(declineWithoutReason.status, 400);
    const cancelWithoutReason = await status(cancellationId, { status: "cancelled" });
    assert.equal(cancelWithoutReason.status, 400);
    assert.equal(appointments.get(cancellationId).status, "confirmed");
    const decline = await status(visitId, { status: "rejected", reason: "Unable to attend clinic" });
    assert.equal(decline.status, 200);
    assert.equal(appointments.get(visitId).rejectionReason, "Unable to attend clinic");
    assert.equal(appointments.get(visitId).statusHistory.at(-1).status, "rejected");
    assert.equal(appointments.get(visitId).paymentStatus, "cancelled");

    const accept = await status(visitId, { status: "confirmed" });
    assert.equal(accept.status, 409);

    const checkInId = "507f1f77bcf86cd799439019";
    const laterCheckInId = "507f1f77bcf86cd799439021";
    appointments.set(checkInId, makeAppointment(checkInId, "pending", today, "00:01"));
    assert.equal((await status(checkInId, { status: "confirmed" })).status, 200);
    assert.equal((await status(checkInId, { status: "checked-in" })).status, 200);
    appointments.set(laterCheckInId, makeAppointment(laterCheckInId, "checked-in", today, "00:02"));
    const outOfOrderStart = await status(laterCheckInId, { status: "in-consultation" });
    assert.equal(outOfOrderStart.status, 409);
    assert.equal(appointments.get(laterCheckInId).status, "checked-in");
    assert.equal((await status(checkInId, { status: "in-consultation" })).status, 200);
    assert.equal((await fetch(`${base}/${checkInId}/complete`, { method: "PATCH", headers })).status, 200);
    assert.equal(appointments.get(checkInId).status, "completed");
    assert.ok(appointments.get(checkInId).completedAt);
    assert.equal((await status(checkInId, { status: "confirmed" })).status, 409);

    const noShow = await status(noShowId, { status: "no-show", reason: "Patient did not attend" });
    assert.equal(noShow.status, 200);
    assert.ok(appointments.get(noShowId).noShowAt);
    assert.equal(appointments.get(noShowId).status, "no-show");

    const cancel = await fetch(`${base}/${cancellationId}/cancel`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ reason: "Clinic schedule change" }),
    });
    assert.equal(cancel.status, 200);
    assert.equal(appointments.get(cancellationId).cancellationReason, "Clinic schedule change");
    const newDate = tomorrow.toISOString().slice(0, 10);
    const nextDate = new Date(`${newDate}T00:00:00.000Z`);
    nextDate.setUTCDate(nextDate.getUTCDate() + 2);
    const rescheduleDate = nextDate.toISOString().slice(0, 10);
    const reschedule = await fetch(`${base}/${rescheduleId}/reschedule`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ date: rescheduleDate, slot: "11:00" }),
    });
    assert.equal(reschedule.status, 200);
    assert.equal(appointments.get(rescheduleId).date.toISOString().slice(0, 10), rescheduleDate);
    assert.equal(appointments.get(rescheduleId).slot, "11:00");
    assert.ok(appointments.get(rescheduleId).statusHistory.some((entry) => entry.action === "rescheduled"));
    assert.ok(releasedSlots.some((filter) => String(filter.slots.$elemMatch.appointment) === rescheduleId));
    assert.ok(notificationRows.length >= 8);
    assert.ok(emitted.some((item) => item.name === "appointment:update" && item.payload.status === "completed"));
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

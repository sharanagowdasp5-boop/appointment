import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import jwt from "jsonwebtoken";
import { Appointment, ClinicQueue, Doctor, DoctorAvailability, Notification, Patient, User } from "../src/models/index.js";
import { errorHandler } from "../src/middleware/index.js";
import appointmentsRouter from "../src/routes/appointments.js";
import { hospitalClock } from "../src/helpers/time.js";

test("concurrent booking requests cannot reserve the same slot twice", async (context) => {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = "test-appointment-booking-secret";
  context.after(() => {
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });

  const patientUserId = "507f1f77bcf86cd799439011";
  const patientId = "507f1f77bcf86cd799439012";
  const doctorId = "507f1f77bcf86cd799439013";
  const doctorUserId = "507f1f77bcf86cd799439014";
  const date = hospitalClock("Asia/Kolkata").date;
  const futureDate = new Date(`${date}T00:00:00.000Z`);
  futureDate.setUTCDate(futureDate.getUTCDate() + 2);
  const bookingDate = futureDate.toISOString().slice(0, 10);
  let slotReserved = false;
  let createdAppointments = 0;
  const persistedAppointments = new Map();
  let lastQueueToken = 0;
  const queueState = { isPaused: false };

  context.mock.method(User, "findById", async (id) => ({ _id: id, role: "patient", isActive: true }));
  context.mock.method(Patient, "findOne", async () => ({ _id: patientId, user: patientUserId }));
  context.mock.method(Patient, "findById", () => ({ select: async () => ({ user: patientUserId }) }));
  context.mock.method(Doctor, "findOne", () => ({
    populate: async () => ({
      _id: doctorId,
      user: doctorUserId,
      name: "Dr. Example",
      fees: 750,
      isActive: true,
      approvalStatus: "approved",
      hospital: { _id: "507f1f77bcf86cd799439015", timeZone: "Asia/Kolkata" },
    }),
  }));
  context.mock.method(Doctor, "findById", () => ({ select: async () => ({ user: doctorUserId }) }));
  context.mock.method(DoctorAvailability, "findOneAndUpdate", async () => {
    if (slotReserved) return null;
    slotReserved = true;
    return { _id: "availability" };
  });
  context.mock.method(DoctorAvailability, "find", () => ({
    sort() { return this; },
    select() { return this; },
    limit: async () => [],
  }));
  context.mock.method(ClinicQueue, "findOneAndUpdate", async (_filter, update) => {
    if (update.$inc?.lastToken) lastQueueToken += update.$inc.lastToken;
    return { ...queueState, lastToken: lastQueueToken };
  });
  context.mock.method(ClinicQueue, "findOne", async () => queueState);
  context.mock.method(Appointment, "find", (filter) => {
    const result = filter.$or
      ? []
      : [...persistedAppointments.values()].filter((appointment) => (
        appointment.doctor === filter.doctor
        && appointment.date.valueOf() === filter.date.valueOf()
        && filter.status.$in.includes(appointment.status)
      ));
    return {
      sort() { return this; },
      select() { return this; },
      populate() { return this; },
      then(resolve, reject) { return Promise.resolve(result).then(resolve, reject); },
    };
  });
  context.mock.method(Appointment, "create", async (data) => {
    createdAppointments += 1;
    const appointment = { paymentStatus: "unpaid", ...data };
    persistedAppointments.set(appointment._id.toString(), appointment);
    return appointment;
  });
  context.mock.method(Appointment, "findById", (id) => ({
    populate: async () => persistedAppointments.get(id.toString()),
  }));
  context.mock.method(Notification, "insertMany", async () => []);

  const app = express();
  app.use(express.json());
  app.locals.io = { to: () => ({ emit() {} }) };
  app.use("/api/appointments", appointmentsRouter);
  app.use(errorHandler);
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });

  try {
    const url = `http://127.0.0.1:${server.address().port}/api/appointments`;
    const headers = {
      authorization: `Bearer ${jwt.sign({ sub: patientUserId }, process.env.JWT_SECRET)}`,
      "content-type": "application/json",
    };
    const patientDetails = {
      fullName: "Example Patient",
      phone: "9876543210",
      email: "patient@example.com",
      age: 34,
      addressType: "home",
      address: {
        houseNumber: "12",
        street: "Market Road",
        locality: "Central",
        city: "Mysuru",
        state: "Karnataka",
        postalCode: "570001",
        country: "India",
      },
      locationConsent: false,
    };
    const booking = () => fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify({ doctorId, date: bookingDate, slot: "10:00", paymentMethod: "razorpay", patientDetails }),
    });
    const responses = await Promise.all([booking(), booking()]);
    assert.deepEqual(responses.map((response) => response.status).sort(), [201, 409]);
    assert.equal(createdAppointments, 1);
    assert.equal([...persistedAppointments.values()][0].paymentStatus, "unpaid");
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

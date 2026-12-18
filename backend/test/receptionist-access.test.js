import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import jwt from "jsonwebtoken";
import { Appointment, Hospital, User } from "../src/models/index.js";
import { errorHandler } from "../src/middleware/index.js";
import appointmentsRouter from "../src/routes/appointments.js";
import { adminRouter } from "../src/routes/management.js";
import receptionRouter from "../src/routes/reception.js";

const userId = "507f1f77bcf86cd799439041";
const hospitalId = "507f1f77bcf86cd799439042";
const appointmentId = "507f1f77bcf86cd799439043";

function queryResult(value) {
  return {
    select() { return this; },
    populate() { return this; },
    sort() { return this; },
    skip() { return this; },
    limit() { return this; },
    then(resolve, reject) { return Promise.resolve(value).then(resolve, reject); },
  };
}

async function startApi(context, path, router) {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = "receptionist-access-test-secret";
  context.after(() => {
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });
  const app = express();
  app.use(express.json());
  app.use(path, router);
  app.use(errorHandler);
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  context.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    authorization: `Bearer ${jwt.sign({ sub: userId }, process.env.JWT_SECRET)}`,
  };
}

test("reception appointment verification queries only its assigned hospital", async (context) => {
  const appointment = {
    _id: appointmentId,
    date: new Date("2026-06-07T00:00:00.000Z"),
    slot: "10:00",
    status: "confirmed",
    visitType: "in-person",
    queueToken: 12,
    patientDetails: { fullName: "A Patient", phone: "9876543210", email: "private@example.test", address: "private" },
    reasonForVisit: "private clinical detail",
    doctor: { name: "Dr. Example", speciality: "Cardiology" },
  };
  let appointmentFilter;
  context.mock.method(User, "findById", async () => ({
    _id: userId,
    role: "receptionist",
    hospital: hospitalId,
    isActive: true,
  }));
  context.mock.method(Hospital, "findOne", () => queryResult({
    _id: hospitalId,
    name: "Assigned Hospital",
    timeZone: "Asia/Kolkata",
  }));
  context.mock.method(Appointment, "findOne", (filter) => {
    appointmentFilter = filter;
    return queryResult(appointment);
  });
  const api = await startApi(context, "/api/reception", receptionRouter);
  const response = await fetch(`${api.url}/api/reception/appointments/${appointmentId}`, {
    headers: { authorization: api.authorization },
  });
  assert.equal(response.status, 200);
  assert.equal(appointmentFilter.hospital, hospitalId);
  assert.ok(appointmentFilter.date instanceof Date);
  const result = await response.json();
  assert.equal(result.appointment.patientName, "A Patient");
  assert.equal(result.appointment.patientPhone, "9876543210");
  assert.equal(result.appointment.queueToken, 12);
  assert.equal("reasonForVisit" in result.appointment, false);
  assert.equal("email" in result.appointment, false);
});

test("reception check-in rejects appointments outside its assigned hospital and today's schedule", async (context) => {
  let appointmentFilter;
  context.mock.method(User, "findById", async () => ({
    _id: userId,
    role: "receptionist",
    hospital: hospitalId,
    isActive: true,
  }));
  context.mock.method(Hospital, "findOne", () => queryResult({
    _id: hospitalId,
    name: "Assigned Hospital",
    timeZone: "Asia/Kolkata",
  }));
  context.mock.method(Appointment, "findOne", (filter) => {
    appointmentFilter = filter;
    return queryResult(null);
  });
  const api = await startApi(context, "/api/reception", receptionRouter);
  const response = await fetch(`${api.url}/api/reception/appointments/${appointmentId}/check-in`, {
    method: "PATCH",
    headers: { authorization: api.authorization },
  });
  assert.equal(response.status, 404);
  assert.equal(appointmentFilter.hospital, hospitalId);
  assert.ok(appointmentFilter.date instanceof Date);
});

test("receptionists cannot use global admin or unrestricted appointment actions", async (context) => {
  context.mock.method(User, "findById", async () => ({
    _id: userId,
    role: "receptionist",
    hospital: hospitalId,
    isActive: true,
  }));
  const adminApi = await startApi(context, "/api/admin", adminRouter);
  const adminResponse = await fetch(`${adminApi.url}/api/admin/users`, {
    headers: { authorization: adminApi.authorization },
  });
  assert.equal(adminResponse.status, 403);

  const appointmentApi = await startApi(context, "/api/appointments", appointmentsRouter);
  const statusResponse = await fetch(`${appointmentApi.url}/api/appointments/${appointmentId}/status`, {
    method: "PATCH",
    headers: { authorization: appointmentApi.authorization, "content-type": "application/json" },
    body: JSON.stringify({ status: "checked-in" }),
  });
  assert.equal(statusResponse.status, 403);
});

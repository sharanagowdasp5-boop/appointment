import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import jwt from "jsonwebtoken";
import { Appointment, Doctor, Patient, User } from "../src/models/index.js";
import { errorHandler } from "../src/middleware/index.js";
import doctorsRouter from "../src/routes/doctors.js";

test("doctor dashboard aggregates are authenticated and restricted to doctor accounts", async (context) => {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = "test-doctor-dashboard-secret";
  context.after(() => {
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });

  const doctorUserId = "507f1f77bcf86cd799439011";
  const patientUserId = "507f1f77bcf86cd799439012";
  const doctorId = "507f1f77bcf86cd799439013";
  const doctor = {
    _id: doctorId,
    rating: 4.7,
    approvalStatus: "approved",
    hospital: { timeZone: "Asia/Kolkata" },
  };
  let receivedPipeline;

  context.mock.method(User, "findById", async (id) => ({
    _id: id,
    role: id === doctorUserId ? "doctor" : "patient",
    isActive: true,
  }));
  context.mock.method(Patient, "findOne", async () => null);
  context.mock.method(Doctor, "findOne", () => ({ populate: async () => doctor }));
  context.mock.method(Appointment, "aggregate", async (pipeline) => {
    receivedPipeline = pipeline;
    return [{
      statuses: [{ _id: "pending", count: 2 }, { _id: "completed", count: 8 }],
      totals: [{ totalAppointments: 12, paidAppointmentCount: 6, paidAppointmentValue: 4500 }],
      todayPatients: [{ count: 2 }],
      todayAppointments: [{ count: 4 }],
      daily: [{ _id: "2026-12-05", appointments: 3 }],
    }];
  });

  const app = express();
  app.use("/api/doctors", doctorsRouter);
  app.use(errorHandler);
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });

  try {
    const baseUrl = `http://127.0.0.1:${server.address().port}/api/doctors/me/dashboard`;
    const doctorToken = jwt.sign({ sub: doctorUserId }, process.env.JWT_SECRET);
    const doctorResponse = await fetch(baseUrl, { headers: { authorization: `Bearer ${doctorToken}` } });
    const doctorBody = await doctorResponse.json();
    assert.equal(doctorResponse.status, 200);
    assert.equal(doctorBody.period, "week");
    assert.deepEqual(doctorBody.metrics, {
      totalAppointments: 12,
      todayAppointments: 4,
      todayPatients: 2,
      pendingRequests: 2,
      confirmedAppointments: 0,
      checkedInAppointments: 0,
      inConsultationAppointments: 0,
      completedConsultations: 8,
      cancelledAppointments: 0,
      noShowAppointments: 0,
      paidAppointmentCount: 6,
      paidAppointmentValue: 4500,
      averageRating: 4.7,
    });
    assert.equal(doctorBody.daily[0].appointments, 3);
    assert.equal(receivedPipeline[0].$match.doctor, doctorId);
    const weekStart = receivedPipeline[1].$facet.daily[0].$match.date.$gte;

    const monthResponse = await fetch(`${baseUrl}?period=month`, { headers: { authorization: `Bearer ${doctorToken}` } });
    const monthBody = await monthResponse.json();
    assert.equal(monthResponse.status, 200);
    assert.equal(monthBody.period, "month");
    const monthStart = receivedPipeline[1].$facet.daily[0].$match.date.$gte;
    assert.equal((weekStart - monthStart) / 86400000, 23);

    const invalidPeriodResponse = await fetch(`${baseUrl}?period=quarter`, { headers: { authorization: `Bearer ${doctorToken}` } });
    assert.equal(invalidPeriodResponse.status, 400);

    const patientToken = jwt.sign({ sub: patientUserId }, process.env.JWT_SECRET);
    const patientResponse = await fetch(baseUrl, { headers: { authorization: `Bearer ${patientToken}` } });
    assert.equal(patientResponse.status, 403);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

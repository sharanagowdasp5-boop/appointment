import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import { Doctor, DoctorAvailability } from "../src/models/index.js";
import { errorHandler } from "../src/middleware/index.js";
import doctorsRouter from "../src/routes/doctors.js";
import { hospitalClock } from "../src/helpers/time.js";

test("doctor directory availability filter only returns doctors with open future slots", async (context) => {
  const doctors = [
    { _id: "507f1f77bcf86cd799439011", hospital: { timeZone: "Asia/Kolkata" } },
    { _id: "507f1f77bcf86cd799439012", hospital: { timeZone: "Asia/Kolkata" } },
    { _id: "507f1f77bcf86cd799439013", hospital: { timeZone: "Asia/Kolkata" } },
  ];
  const tomorrow = new Date(`${hospitalClock("Asia/Kolkata").date}T00:00:00.000Z`);
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  let availabilityQueryCount = 0;
  let availabilityQuery;

  context.mock.method(Doctor, "find", () => ({
    limit() { return this; },
    sort() { return this; },
    populate() { return this; },
    then(resolve, reject) { return Promise.resolve(doctors).then(resolve, reject); },
  }));
  context.mock.method(DoctorAvailability, "find", (query) => {
    availabilityQueryCount += 1;
    availabilityQuery = query;
    return {
      select: async () => [
        { doctor: doctors[0]._id, date: tomorrow, slots: [{ startAt: "23:00", isBooked: false }] },
        { doctor: doctors[1]._id, date: tomorrow, slots: [{ startAt: "23:00", isBooked: true }] },
        { doctor: doctors[2]._id, date: tomorrow, isBlocked: true, slots: [{ startAt: "23:00", isBooked: false }] },
      ],
    };
  });

  const app = express();
  app.use("/api/doctors", doctorsRouter);
  app.use(errorHandler);
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });

  try {
    const baseUrl = `http://127.0.0.1:${server.address().port}/api/doctors`;
    const allResponse = await fetch(baseUrl);
    const allBody = await allResponse.json();
    assert.equal(allResponse.status, 200);
    assert.equal(allBody.doctors.length, doctors.length);
    assert.equal(availabilityQueryCount, 0);

    const availableResponse = await fetch(`${baseUrl}?available=true`);
    const availableBody = await availableResponse.json();
    assert.equal(availableResponse.status, 200);
    assert.deepEqual(availableBody.doctors.map((doctor) => doctor._id), [doctors[0]._id]);
    assert.deepEqual(availabilityQuery.doctor.$in, doctors.map((doctor) => doctor._id));
    assert.equal(availabilityQuery["slots.isBooked"], false);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

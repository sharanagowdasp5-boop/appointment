import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import {
  AuditLog,
  AdmissionBooking,
  Bed,
  Department,
  Doctor,
  Hospital,
  Patient,
  RolePermissionPolicy,
  Room,
  User,
} from "../src/models/index.js";
import { errorHandler } from "../src/middleware/index.js";
import admissionsRouter from "../src/routes/admissions.js";
import { createAdmissionBookingSchema } from "../src/validators/admissions.js";

const userId = "507f1f77bcf86cd799439041";
const patientId = "507f1f77bcf86cd799439042";
const hospitalId = "507f1f77bcf86cd799439043";

function queryResult(value) {
  return {
    select() { return this; },
    sort() { return this; },
    skip() { return this; },
    limit() { return this; },
    session() { return this; },
    populate() { return this; },
    lean() { return Promise.resolve(value); },
    then(resolve, reject) { return Promise.resolve(value).then(resolve, reject); },
  };
}

async function startApi(context, role = "patient", policyPermissions = null) {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = "admissions-test-secret";
  context.after(() => {
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });
  context.mock.method(User, "findById", () => queryResult({
    _id: userId,
    name: "Test Patient",
    phone: "5551234567",
    role,
    hospital: ["receptionist", "nurse", "hospital_admin"].includes(role) ? hospitalId : null,
    isActive: true,
    tokenVersion: 0,
  }));
  context.mock.method(RolePermissionPolicy, "findOne", () => queryResult(
    policyPermissions ? { permissions: policyPermissions } : null,
  ));
  if (role === "patient") {
    context.mock.method(Patient, "findOne", () => queryResult({
      _id: patientId,
      user: userId,
      phone: "5551234567",
    }));
  }

  const app = express();
  app.use(express.json());
  app.use("/api/admissions", admissionsRouter);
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

test("nurse admission access is limited to the assigned hospital and excludes room administration", async (context) => {
  let bookingFilter;
  context.mock.method(AdmissionBooking, "find", (filter) => {
    bookingFilter = filter;
    return queryResult([]);
  });
  context.mock.method(Bed, "aggregate", async () => []);
  const api = await startApi(context, "nurse");
  const response = await fetch(`${api.url}/api/admissions/bookings`, {
    headers: { authorization: api.authorization },
  });
  assert.equal(response.status, 200);
  assert.equal(bookingFilter.hospital, hospitalId);

  const crossHospitalResponse = await fetch(`${api.url}/api/admissions/bookings?hospital=507f1f77bcf86cd799439099`, {
    headers: { authorization: api.authorization },
  });
  assert.equal(crossHospitalResponse.status, 403);

  const roomsResponse = await fetch(`${api.url}/api/admissions/rooms`, {
    headers: { authorization: api.authorization },
  });
  assert.equal(roomsResponse.status, 403);
});

test("hospital administrator role policy can disable admission access", async (context) => {
  const api = await startApi(context, "hospital_admin", []);
  const response = await fetch(`${api.url}/api/admissions/bookings`, {
    headers: { authorization: api.authorization },
  });
  assert.equal(response.status, 403);
});

test("admission requests require a room category and matching bed category", () => {
  const valid = {
    hospital: hospitalId,
    roomType: "private_room",
    bedType: "private",
    requestedAdmissionDate: "2027-01-20",
    admissionReason: "Scheduled surgical procedure",
  };
  assert.equal(createAdmissionBookingSchema.safeParse(valid).success, true);
  assert.equal(createAdmissionBookingSchema.safeParse({ ...valid, bedType: "general" }).success, false);
  assert.equal(createAdmissionBookingSchema.safeParse({ ...valid, roomType: "icu_room", bedType: "icu" }).success, true);
});

test("patient booking requests are pending and do not reserve beds", async (context) => {
  const tomorrow = new Date();
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  const requestedAdmissionDate = tomorrow.toISOString().slice(0, 10);
  let created;
  let bedAllocationAttempts = 0;
  context.mock.method(Hospital, "findOne", () => queryResult({ _id: hospitalId, timeZone: "UTC" }));
  context.mock.method(Room, "findOne", () => queryResult({ pricePerDay: 4500 }));
  context.mock.method(AdmissionBooking, "create", async (document) => {
    created = document;
    return { ...document, _id: "507f1f77bcf86cd799439044", bookingId: "MBK-TEST-1" };
  });
  context.mock.method(Bed, "findOneAndUpdate", async () => {
    bedAllocationAttempts += 1;
    return null;
  });

  const api = await startApi(context);
  const response = await fetch(`${api.url}/api/admissions/bookings`, {
    method: "POST",
    headers: { authorization: api.authorization, "content-type": "application/json" },
    body: JSON.stringify({
      hospital: hospitalId,
      roomType: "private_room",
      bedType: "private",
      requestedAdmissionDate,
      admissionReason: "Scheduled surgical procedure",
    }),
  });
  const result = await response.json();
  assert.equal(response.status, 201);
  assert.equal(result.booking.bookingId, "MBK-TEST-1");
  assert.equal(created.status, "pending");
  assert.equal(created.estimatedCost, 4500);
  assert.equal(created.bed, undefined);
  assert.equal(bedAllocationAttempts, 0);
});

test("a patient's pending booking response omits room and bed allocation details", async (context) => {
  const pendingBooking = {
    _id: "507f1f77bcf86cd799439045",
    patient: patientId,
    status: "pending",
    room: { roomNumber: "R-101" },
    bed: { bedNumber: "B-101" },
  };
  let queryFilter;
  context.mock.method(AdmissionBooking, "find", (filter) => {
    queryFilter = filter;
    return queryResult([pendingBooking]);
  });

  const api = await startApi(context);
  const response = await fetch(`${api.url}/api/admissions/bookings/me`, {
    headers: { authorization: api.authorization },
  });
  const result = await response.json();
  assert.equal(response.status, 200);
  assert.deepEqual(queryFilter, { patient: patientId });
  assert.equal("room" in result.bookings[0], false);
  assert.equal("bed" in result.bookings[0], false);
});

test("public hospital directory filters verified hospitals and returns live availability", async (context) => {
  const updatedAt = new Date("2026-01-02T03:04:05.000Z");
  const roomId = "507f1f77bcf86cd799439061";
  let hospitalFilter;
  context.mock.method(Hospital, "find", (filter) => {
    hospitalFilter = filter;
    return queryResult([{
    _id: hospitalId,
    name: "Central Hospital",
    contactDetailsVerified: true,
    address: { city: "Example City" },
    bedInventory: { totalBeds: 999, occupiedBeds: 0 },
    }]);
  });
  context.mock.method(Hospital, "countDocuments", async () => 1);
  context.mock.method(Department, "distinct", async () => [hospitalId]);
  context.mock.method(Department, "find", () => queryResult([]));
  context.mock.method(Doctor, "distinct", async () => []);
  context.mock.method(Doctor, "find", () => queryResult([]));
  context.mock.method(Room, "find", () => queryResult([{
    _id: roomId,
    hospital: hospitalId,
    roomNumber: "PRIVATE-ROOM-7",
    roomType: "private_room",
    floor: "7",
    facilities: ["Bathroom"],
    pricePerDay: 4500,
    hasAC: true,
    updatedAt,
  }]));
  context.mock.method(Bed, "aggregate", async (pipeline) => {
    const grouping = pipeline.find((stage) => stage.$group)?.$group;
    if (grouping?._id?.hospital) {
      return [{
        _id: { hospital: hospitalId, bedType: "private", status: "available", lastUpdatedAt: updatedAt },
        count: 2,
        lastUpdatedAt: updatedAt,
      }];
    }
    return [{ _id: { room: roomId, status: "available" }, count: 2 }];
  });

  const app = express();
  app.use(express.json());
  app.use("/api/admissions", admissionsRouter);
  app.use(errorHandler);
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  context.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/admissions/hospitals?q=Central&city=Example%20City&specialty=Cardiology&ownership=government&page=1&pageSize=8`);
  const result = await response.json();
  assert.equal(response.status, 200);
  assert.equal(hospitalFilter.isActive, true);
  assert.equal(hospitalFilter.contactDetailsVerified, true);
  assert.equal(hospitalFilter.ownership, "government");
  assert.deepEqual(hospitalFilter._id, { $in: [hospitalId] });
  assert.equal(hospitalFilter["address.city"] instanceof RegExp, true);
  assert.equal(hospitalFilter.$or.length, 3);
  assert.equal(result.total, 1);
  assert.equal(result.page, 1);
  const [hospital] = result.hospitals;
  assert.equal(hospital.availability.byType.private.available, 2);
  assert.equal(hospital.availability.lastUpdatedAt, updatedAt.toISOString());
  assert.equal(hospital.roomTypes[0].availableBedCount, 2);
  assert.equal("bedInventory" in hospital, false);
  assert.equal("rooms" in hospital, false);
  assert.deepEqual(hospital.address, { city: "Example City" });
  assert.equal("roomNumber" in hospital.roomTypes[0], false);
});

test("staff booking queues report current available beds for the requested room category", async (context) => {
  context.mock.method(AdmissionBooking, "find", () => queryResult([{
    _id: "507f1f77bcf86cd799439071",
    bookingId: "MBK-STAFF-1",
    hospital: { _id: hospitalId, name: "Test Hospital" },
    roomType: "private_room",
    bedType: "private",
    status: "pending",
  }]));
  context.mock.method(Bed, "aggregate", async (pipeline) => {
    assert.equal(pipeline.some((stage) => stage.$match?.["roomDetails.status"] === "active"), true);
    return [{
      _id: {
        hospital: new mongoose.Types.ObjectId(hospitalId),
        roomType: "private_room",
        bedType: "private",
      },
      count: 3,
    }];
  });

  const api = await startApi(context, "receptionist");
  const response = await fetch(`${api.url}/api/admissions/bookings`, {
    headers: { authorization: api.authorization },
  });
  const result = await response.json();
  assert.equal(response.status, 200);
  assert.equal(result.bookings[0].currentAvailableBeds, 3);
});

test("concurrent staff approvals cannot allocate one bed to two admission requests", async (context) => {
  const ids = ["507f1f77bcf86cd799439051", "507f1f77bcf86cd799439052"];
  const roomId = "507f1f77bcf86cd799439053";
  const bedId = "507f1f77bcf86cd799439054";
  const bed = { _id: bedId, hospital: hospitalId, room: roomId, bedType: "private", status: "available" };
  const bookings = new Map(ids.map((id) => [id, {
    _id: id,
    bookingId: `MBK-${id.slice(-2)}`,
    hospital: hospitalId,
    roomType: "private_room",
    bedType: "private",
    status: "pending",
    statusHistory: [],
    async save() {},
  }]));
  let allocationAttempts = 0;
  context.mock.method(mongoose, "startSession", async () => ({
    withTransaction: async (callback) => callback(),
    endSession: async () => {},
  }));
  context.mock.method(AdmissionBooking, "findOne", (filter) => queryResult(bookings.get(filter._id)));
  context.mock.method(Room, "find", () => queryResult([{ _id: roomId }]));
  context.mock.method(Bed, "findOneAndUpdate", async (filter, update) => {
    allocationAttempts += 1;
    if (filter.status !== "available" || bed.status !== "available") return null;
    Object.assign(bed, update.$set);
    return bed;
  });
  context.mock.method(AuditLog, "create", async (entries) => entries);

  const api = await startApi(context, "receptionist");
  const responses = await Promise.all(ids.map((id) => fetch(`${api.url}/api/admissions/bookings/${id}/approve`, {
    method: "POST",
    headers: { authorization: api.authorization },
  })));
  const statuses = responses.map((response) => response.status).sort();
  assert.deepEqual(statuses, [200, 409]);
  assert.equal(allocationAttempts, 2);
  assert.equal(bookings.get(ids.find((id) => bookings.get(id).status === "approved")).bed, bedId);
  assert.equal([...bookings.values()].filter((booking) => booking.status === "approved").length, 1);
  assert.equal(bed.status, "reserved");
});

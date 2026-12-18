import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import jwt from "jsonwebtoken";
import { AuditLog, Bed, Department, Hospital, RolePermissionPolicy, Room, User } from "../src/models/index.js";
import { errorHandler } from "../src/middleware/index.js";
import bedsRouter from "../src/routes/beds.js";

const userId = "507f1f77bcf86cd799439041";
const hospitalId = "507f1f77bcf86cd799439042";
const otherHospitalId = "507f1f77bcf86cd799439043";
const bedId = "507f1f77bcf86cd799439044";

function queryResult(value) {
  return {
    select() { return this; },
    sort() { return this; },
    skip() { return this; },
    limit() { return this; },
    populate() { return this; },
    lean() { return Promise.resolve(value); },
    then(resolve, reject) { return Promise.resolve(value).then(resolve, reject); },
  };
}

async function startApi(context, role = "receptionist") {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = "bed-management-test-secret";
  context.after(() => {
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });
  context.mock.method(User, "findById", () => queryResult({
    _id: userId,
    role,
    hospital: hospitalId,
    isActive: true,
    tokenVersion: 0,
  }));
  context.mock.method(RolePermissionPolicy, "findOne", () => queryResult(null));
  const app = express();
  app.use(express.json());
  app.use("/api/beds", bedsRouter);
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

test("receptionists can only see and operate beds in their assigned hospital", async (context) => {
  const bed = {
    _id: bedId,
    hospital: hospitalId,
    bedNumber: "A-101",
    status: "available",
  };
  let listFilter;
  let assignmentFilter;
  let dischargeFilter;
  context.mock.method(Bed, "find", (filter) => {
    listFilter = filter;
    return queryResult([bed]);
  });

  context.mock.method(Bed, "countDocuments", async (filter) => {
    if (!filter.status) return 1;
    return filter.status === "available" ? 1 : 0;
  });
  context.mock.method(Bed, "findOneAndUpdate", async (filter, update) => {
    if (filter.status?.$in) {
      assignmentFilter = filter;
      return { ...bed, ...update.$set };
    }
    dischargeFilter = filter;
    return { ...bed, ...update.$set };
  });
  context.mock.method(AuditLog, "create", async (entry) => entry);

  const api = await startApi(context);
  const listResponse = await fetch(`${api.url}/api/beds`, {
    headers: { authorization: api.authorization },
  });
  assert.equal(listResponse.status, 200);
  assert.equal(listFilter.hospital, hospitalId);
  assert.equal((await listResponse.json()).summary.availableBeds, 1);

  const crossHospitalResponse = await fetch(`${api.url}/api/beds?hospital=${otherHospitalId}`, {
    headers: { authorization: api.authorization },
  });
  assert.equal(crossHospitalResponse.status, 403);

  const assignResponse = await fetch(`${api.url}/api/beds/${bedId}/assign`, {
    method: "POST",
    headers: { authorization: api.authorization },
  });
  assert.equal(assignResponse.status, 200);
  assert.equal(assignmentFilter.hospital, hospitalId);
  assert.deepEqual(assignmentFilter.status.$in, ["available", "reserved"]);
  assert.equal((await assignResponse.json()).bed.status, "occupied");

  const dischargeResponse = await fetch(`${api.url}/api/beds/${bedId}/discharge`, {
    method: "POST",
    headers: { authorization: api.authorization },
  });
  assert.equal(dischargeResponse.status, 200);
  assert.equal(dischargeFilter.hospital, hospitalId);
  assert.equal(dischargeFilter.status, "occupied");
  assert.equal((await dischargeResponse.json()).bed.status, "available");

  const createResponse = await fetch(`${api.url}/api/beds`, {
    method: "POST",
    headers: { authorization: api.authorization, "content-type": "application/json" },
    body: JSON.stringify({
      hospital: hospitalId,
      bedNumber: "A-102",
      ward: "General",
      floor: "1",
      bedType: "general",
    }),
  });
  assert.equal(createResponse.status, 403);
});

test("nurses can view and assign beds only at their assigned hospital", async (context) => {
  let listFilter;
  let assignmentFilter;
  const bed = { _id: bedId, hospital: hospitalId, bedNumber: "N-101", status: "available" };
  context.mock.method(Bed, "find", (filter) => {
    listFilter = filter;
    return queryResult([bed]);
  });
  context.mock.method(Bed, "countDocuments", async () => 1);
  context.mock.method(Bed, "findOneAndUpdate", async (filter, update) => {
    assignmentFilter = filter;
    return { ...bed, ...update.$set };
  });
  context.mock.method(AuditLog, "create", async (entry) => entry);

  const api = await startApi(context, "nurse");
  const listResponse = await fetch(`${api.url}/api/beds`, {
    headers: { authorization: api.authorization },
  });
  assert.equal(listResponse.status, 200);
  assert.equal(listFilter.hospital, hospitalId);

  const assignResponse = await fetch(`${api.url}/api/beds/${bedId}/assign`, {
    method: "POST",
    headers: { authorization: api.authorization },
  });
  assert.equal(assignResponse.status, 200);
  assert.equal(assignmentFilter.hospital, hospitalId);

  const crossHospitalResponse = await fetch(`${api.url}/api/beds?hospital=${otherHospitalId}`, {
    headers: { authorization: api.authorization },
  });
  assert.equal(crossHospitalResponse.status, 403);

  const createResponse = await fetch(`${api.url}/api/beds`, {
    method: "POST",
    headers: { authorization: api.authorization, "content-type": "application/json" },
    body: JSON.stringify({ hospital: hospitalId, bedNumber: "N-102", ward: "General", floor: "1", bedType: "general" }),
  });
  assert.equal(createResponse.status, 403);
});

test("receptionist bed options are restricted to their assigned hospital", async (context) => {
  let hospitalFilter;
  let departmentFilter;
  let roomFilter;
  const distinctFilters = {};
  context.mock.method(Hospital, "find", (filter) => {
    hospitalFilter = filter;
    return queryResult([{ _id: hospitalId, name: "Assigned Hospital" }]);
  });
  context.mock.method(Department, "find", (filter) => {
    departmentFilter = filter;
    return queryResult([{ _id: "department-1", name: "Emergency", hospital: hospitalId }]);
  });
  context.mock.method(Room, "find", (filter) => {
    roomFilter = filter;
    return queryResult([]);
  });
  context.mock.method(Bed, "distinct", async (field, filter) => {
    distinctFilters[field] = filter;
    return field === "ward" ? ["Emergency"] : ["1"];
  });

  const api = await startApi(context);
  const response = await fetch(`${api.url}/api/beds/options`, {
    headers: { authorization: api.authorization },
  });
  assert.equal(response.status, 200);
  assert.deepEqual(hospitalFilter, { isActive: true, _id: hospitalId });
  assert.deepEqual(departmentFilter, { hospital: { $in: [hospitalId] } });
  assert.deepEqual(roomFilter, { hospital: { $in: [hospitalId] }, status: "active" });
  assert.deepEqual(distinctFilters, { ward: { hospital: hospitalId }, floor: { hospital: hospitalId } });
  assert.deepEqual((await response.json()).hospitals.map((hospital) => hospital.name), ["Assigned Hospital"]);
});

test("hospital administrators can create beds only at their assigned hospital", async (context) => {
  const departmentId = "507f1f77bcf86cd799439045";
  let createdBed;
  context.mock.method(Hospital, "exists", async (filter) => filter._id === hospitalId && filter.isActive);
  context.mock.method(Department, "exists", async (filter) => filter._id === departmentId && filter.hospital === hospitalId);
  context.mock.method(Bed, "create", async (details) => {
    createdBed = { ...details, _id: bedId };
    return createdBed;
  });
  context.mock.method(AuditLog, "create", async (entry) => entry);

  const api = await startApi(context, "hospital_admin");
  const response = await fetch(`${api.url}/api/beds`, {
    method: "POST",
    headers: { authorization: api.authorization, "content-type": "application/json" },
    body: JSON.stringify({
      hospital: hospitalId,
      department: departmentId,
      bedNumber: "ICU-01",
      ward: "Critical Care",
      floor: "2",
      bedType: "icu",
    }),
  });
  assert.equal(response.status, 201);
  assert.equal(createdBed.hospital, hospitalId);
  assert.equal(createdBed.status, "available");

  const crossHospitalResponse = await fetch(`${api.url}/api/beds`, {
    method: "POST",
    headers: { authorization: api.authorization, "content-type": "application/json" },
    body: JSON.stringify({
      hospital: otherHospitalId,
      bedNumber: "ICU-02",
      ward: "Critical Care",
      floor: "2",
      bedType: "icu",
    }),
  });
  assert.equal(crossHospitalResponse.status, 403);
});

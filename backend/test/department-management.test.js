import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import jwt from "jsonwebtoken";
import { Appointment, AuditLog, Bed, Department, Doctor, Hospital, RolePermissionPolicy, User } from "../src/models/index.js";
import { errorHandler } from "../src/middleware/index.js";
import { adminRouter } from "../src/routes/management.js";
import { managementRequestSchema5, managementRequestSchema6 } from "../src/validators/management.js";

const userId = "507f1f77bcf86cd799439041";
const hospitalId = "507f1f77bcf86cd799439042";
const otherHospitalId = "507f1f77bcf86cd799439043";
const departmentId = "507f1f77bcf86cd799439044";
const doctorId = "507f1f77bcf86cd799439045";

function queryResult(value) {
  return {
    select() { return this; },
    sort() { return this; },
    populate() { return this; },
    lean() { return Promise.resolve(value); },
    then(resolve, reject) { return Promise.resolve(value).then(resolve, reject); },
  };
}

async function startApi(context, role = "admin") {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = "department-management-test-secret";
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
  app.use("/api/admin", adminRouter);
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

test("department request schemas validate fields and unique doctor assignments", () => {
  const createRequest = {
    name: "Cardiology",
    departmentCode: "CARD",
    description: "Heart care",
    hospital: hospitalId,
    assignedDoctors: [doctorId],
  };
  assert.equal(managementRequestSchema5.safeParse(createRequest).success, true);
  assert.equal(managementRequestSchema5.safeParse({ ...createRequest, assignedDoctors: [doctorId, doctorId] }).success, false);
  assert.equal(managementRequestSchema6.safeParse({ assignedDoctors: [doctorId] }).success, true);
  assert.equal(managementRequestSchema6.safeParse({}).success, false);
});

test("department creation stores metadata, assigns hospital doctors, and returns counts", async (context) => {
  let createdValues;
  const department = {
    _id: departmentId,
    name: "Cardiology",
    departmentCode: "CARD",
    description: "Heart care",
    image: "",
    hospital: { _id: hospitalId, name: "Central Hospital" },
    isActive: true,
  };
  context.mock.method(Hospital, "exists", async () => true);
  context.mock.method(Department, "exists", async () => null);
  context.mock.method(Department, "create", async (values) => {
    createdValues = values;
    return { ...department, ...values };
  });
  context.mock.method(Department, "findById", () => queryResult(department));
  context.mock.method(Doctor, "find", (filter) => queryResult(filter.department
    ? [{ _id: doctorId, name: "Dr. Alex", speciality: "Cardiology", department: departmentId, hospital: hospitalId }]
    : [{ _id: doctorId }]));
  context.mock.method(Doctor, "updateMany", async () => ({ modifiedCount: 1 }));
  context.mock.method(Appointment, "aggregate", async () => [{ _id: departmentId, count: 5 }]);
  context.mock.method(AuditLog, "create", async (entry) => entry);

  const api = await startApi(context);
  const response = await fetch(`${api.url}/api/admin/departments`, {
    method: "POST",
    headers: { authorization: api.authorization, "content-type": "application/json" },
    body: JSON.stringify({
      name: "Cardiology",
      departmentCode: "card",
      description: "Heart care",
      hospital: hospitalId,
      assignedDoctors: [doctorId],
    }),
  });

  assert.equal(response.status, 201);
  assert.equal(createdValues.departmentCode, "CARD");
  assert.equal(Object.hasOwn(createdValues, "assignedDoctors"), false);
  const payload = await response.json();
  assert.equal(payload.department.departmentName, "Cardiology");
  assert.equal(payload.department.status, "active");
  assert.equal(payload.department.doctorCount, 1);
  assert.equal(payload.department.appointmentCount, 5);
  assert.equal(payload.department.assignedDoctors[0].name, "Dr. Alex");
});

test("department names are unique without regard to case within one hospital", async (context) => {
  context.mock.method(Hospital, "exists", async () => true);
  context.mock.method(Department, "exists", async (filter) => filter.name ? { _id: departmentId } : null);
  context.mock.method(Department, "create", async () => {
    assert.fail("A duplicate department must not be created.");
  });
  const api = await startApi(context);
  const response = await fetch(`${api.url}/api/admin/departments`, {
    method: "POST",
    headers: { authorization: api.authorization, "content-type": "application/json" },
    body: JSON.stringify({ name: "cardiology", hospital: hospitalId }),
  });
  assert.equal(response.status, 409);
  assert.match((await response.json()).message, /department with this name already exists/i);
});

test("hospital administrators cannot create a department for another hospital", async (context) => {
  const api = await startApi(context, "hospital_admin");
  const response = await fetch(`${api.url}/api/admin/departments`, {
    method: "POST",
    headers: { authorization: api.authorization, "content-type": "application/json" },
    body: JSON.stringify({
      name: "Neurology",
      hospital: otherHospitalId,
    }),
  });
  assert.equal(response.status, 403);
  assert.match((await response.json()).message, /assigned hospital/);
});

test("hospital administrators only receive departments, doctors, and hospitals from their assigned hospital", async (context) => {
  const filters = {};
  context.mock.method(Department, "find", (filter) => {
    filters.departments = filter;
    return queryResult([]);
  });
  context.mock.method(Doctor, "find", (filter) => {
    filters.doctors = filter;
    return queryResult([]);
  });
  context.mock.method(Hospital, "find", (filter) => {
    filters.hospitals = filter;
    return queryResult([]);
  });
  const api = await startApi(context, "hospital_admin");

  for (const resource of ["departments", "doctors", "hospitals"]) {
    const response = await fetch(`${api.url}/api/admin/${resource}`, {
      headers: { authorization: api.authorization },
    });
    assert.equal(response.status, 200);
  }
  assert.deepEqual(filters, {
    departments: { hospital: hospitalId },
    doctors: { hospital: hospitalId },
    hospitals: { _id: hospitalId },
  });
});

test("department creation rejects doctors from a different hospital before saving", async (context) => {
  let created = false;
  context.mock.method(Hospital, "exists", async () => true);
  context.mock.method(Department, "exists", async () => null);
  context.mock.method(Doctor, "find", () => queryResult([]));
  context.mock.method(Department, "create", async () => {
    created = true;
    return {};
  });
  const api = await startApi(context);
  const response = await fetch(`${api.url}/api/admin/departments`, {
    method: "POST",
    headers: { authorization: api.authorization, "content-type": "application/json" },
    body: JSON.stringify({
      name: "Neurology",
      hospital: hospitalId,
      assignedDoctors: [doctorId],
    }),
  });

  assert.equal(response.status, 400);
  assert.match((await response.json()).message, /belong to this department’s hospital/);
  assert.equal(created, false);
});

test("department deletion is blocked while doctors, beds, or appointments reference it", async (context) => {
  let deleted = false;
  context.mock.method(Department, "findOne", () => queryResult({
    _id: departmentId,
    name: "Cardiology",
    hospital: hospitalId,
    image: "",
  }));
  context.mock.method(Doctor, "countDocuments", async () => 1);
  context.mock.method(Bed, "countDocuments", async () => 0);
  context.mock.method(Appointment, "countDocuments", async () => 2);
  context.mock.method(Department, "deleteOne", async () => {
    deleted = true;
  });

  const api = await startApi(context);
  const response = await fetch(`${api.url}/api/admin/departments/${departmentId}`, {
    method: "DELETE",
    headers: { authorization: api.authorization },
  });

  assert.equal(response.status, 409);
  assert.match((await response.json()).message, /1 doctors, 0 beds, 2 appointments/);
  assert.equal(deleted, false);
});

import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import jwt from "jsonwebtoken";
import { Patient, User } from "../src/models/index.js";
import { errorHandler } from "../src/middleware/index.js";
import patientsRouter from "../src/routes/patients.js";

test("saved addresses are scoped to a patient and choose a single default", async (context) => {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = "test-patient-addresses-secret";
  context.after(() => {
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });

  const userId = "507f1f77bcf86cd799439011";
  const firstAddressId = "507f1f77bcf86cd799439012";
  const secondAddressId = "507f1f77bcf86cd799439013";
  const addresses = [];
  addresses.id = (id) => addresses.find((address) => String(address._id) === String(id));
  addresses.pull = (id) => {
    const index = addresses.findIndex((address) => String(address._id) === String(id));
    if (index >= 0) addresses.splice(index, 1);
  };
  const patient = {
    _id: "507f1f77bcf86cd799439014",
    user: userId,
    phone: "555-0123",
    addresses,
    save: async () => {},
  };
  let userRole = "patient";
  context.mock.method(User, "findById", async (id) => ({ _id: id, role: userRole, isActive: true, name: "Alex Patient", email: "alex@example.test" }));
  context.mock.method(Patient, "findOne", async () => patient);
  const app = express();
  app.use(express.json());
  app.use("/api/patients", patientsRouter);
  app.use(errorHandler);
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });

  try {
    const url = `http://127.0.0.1:${server.address().port}/api/patients/me/addresses`;
    const headers = {
      authorization: `Bearer ${jwt.sign({ sub: userId }, process.env.JWT_SECRET)}`,
      "content-type": "application/json",
    };
    const address = (city) => ({
      fullName: "Alex Patient",
      phone: "555-0123",
      addressType: "home",
      houseNumber: "10",
      street: "Main Street",
      locality: "Central",
      city,
      state: "State",
      postalCode: "12345",
      country: "Country",
    });

    const first = await fetch(url, { method: "POST", headers, body: JSON.stringify(address("First City")) });
    assert.equal(first.status, 201);
    addresses[0]._id = firstAddressId;
    assert.equal(addresses[0].isDefault, true);

    const second = await fetch(url, { method: "POST", headers, body: JSON.stringify({ ...address("Second City"), isDefault: true }) });
    assert.equal(second.status, 201);
    addresses[1]._id = secondAddressId;
    assert.equal(addresses[0].isDefault, false);
    assert.equal(addresses[1].isDefault, true);

    const foreignAddress = await fetch(`${url}/${"507f1f77bcf86cd799439099"}`, { method: "DELETE", headers });
    assert.equal(foreignAddress.status, 404);
    assert.equal(addresses.length, 2);

    userRole = "doctor";
    const doctorAccess = await fetch(url, { headers });
    assert.equal(doctorAccess.status, 403);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

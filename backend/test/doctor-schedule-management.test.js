import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import jwt from "jsonwebtoken";
import { Types } from "mongoose";
import {
  Appointment,
  AuditLog,
  ClinicQueue,
  Department,
  Doctor,
  DoctorAvailability,
  DoctorLeave,
  DoctorSchedule,
  Hospital,
  HospitalHoliday,
  Notification,
  Patient,
  Payment,
  User,
} from "../src/models/index.js";
import { errorHandler } from "../src/middleware/index.js";
import schedulesRouter from "../src/routes/schedules.js";
import appointmentsRouter from "../src/routes/appointments.js";
import { buildSlotsFromSchedule, detectScheduleOverlaps, isSlotBlockedByLeave } from "../src/services/schedule-engine.js";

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

function nextWeekdayDate(targetWeekdayIndex, offsetDays = 7) {
  // targetWeekdayIndex: 0=Sun..6=Sat
  const base = new Date();
  base.setUTCHours(0, 0, 0, 0);
  base.setUTCDate(base.getUTCDate() + offsetDays);
  while (base.getUTCDay() !== targetWeekdayIndex) {
    base.setUTCDate(base.getUTCDate() + 1);
  }
  return base.toISOString().slice(0, 10);
}

test("schedule engine unit logic: break exclusion & half-day leave blocking", () => {
  const slots = buildSlotsFromSchedule({
    _id: "sched1",
    scheduleType: "regular",
    startTime: "09:00",
    endTime: "12:00",
    breakStartTime: "10:00",
    breakEndTime: "11:00",
    slotDuration: 30,
    consultationFee: 600,
  });
  assert.deepEqual(
    slots.map((s) => s.startAt),
    ["09:00", "09:30", "11:00", "11:30"],
  );

  const morningLeave = { status: "approved", leaveType: "half_day", halfDayPeriod: "morning" };
  assert.equal(isSlotBlockedByLeave(morningLeave, "09:30"), true);
  assert.equal(isSlotBlockedByLeave(morningLeave, "14:00"), false);

  const emergencyLeave = { status: "approved", leaveType: "emergency" };
  assert.equal(isSlotBlockedByLeave(emergencyLeave, "15:00"), true);
});

test("doctor schedule management API: overlap prevention, role isolation, leave & holiday blocking, and concurrent booking", async (context) => {
  const prevSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = "test-doctor-schedule-secret-32chars!";
  context.after(() => {
    if (prevSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = prevSecret;
  });

  const superAdminId = new Types.ObjectId().toString();
  const hospAdminAId = new Types.ObjectId().toString();
  const hospAdminBId = new Types.ObjectId().toString();
  const docUserId = new Types.ObjectId().toString();
  const patientUserId = new Types.ObjectId().toString();
  const patientId = new Types.ObjectId().toString();

  const hospitalAId = new Types.ObjectId().toString();
  const hospitalBId = new Types.ObjectId().toString();
  const deptAId = new Types.ObjectId().toString();
  const doctorAId = new Types.ObjectId().toString();

  const hospitals = [
    { _id: hospitalAId, name: "Metro Heart Center", timeZone: "Asia/Kolkata", isActive: true, verificationStatus: "approved" },
    { _id: hospitalBId, name: "Sunrise Clinic", timeZone: "Asia/Kolkata", isActive: true, verificationStatus: "approved" },
  ];
  const departments = [
    { _id: deptAId, name: "Cardiology", hospital: hospitalAId, isActive: true, status: "active" },
  ];
  const doctors = [
    {
      _id: doctorAId,
      user: docUserId,
      name: "Dr. Ananya Rao",
      speciality: "Cardiology",
      hospital: hospitals[0],
      department: departments[0],
      fees: 800,
      consultationFee: 800,
      averageConsultationMinutes: 30,
      isActive: true,
      approvalStatus: "approved",
      toString() { return doctorAId; },
    },
  ];
  const users = new Map([
    [superAdminId, { _id: superAdminId, role: "super_admin", name: "Super Admin", isActive: true }],
    [hospAdminAId, { _id: hospAdminAId, role: "hospital_admin", name: "Admin A", hospital: hospitalAId, isActive: true }],
    [hospAdminBId, { _id: hospAdminBId, role: "hospital_admin", name: "Admin B", hospital: hospitalBId, isActive: true }],
    [docUserId, { _id: docUserId, role: "doctor", name: "Dr. Ananya Rao", hospital: hospitalAId, isActive: true }],
    [patientUserId, { _id: patientUserId, role: "patient", name: "Rohan Mehta", isActive: true }],
  ]);

  const scheduleStore = [];
  const leaveStore = [];
  const holidayStore = [];
  const availabilityStore = [];
  const appointmentStore = [];
  let queueCounter = 0;

  const hydrateSchedule = (doc) => ({
    ...doc,
    hospitalId: hospitals.find((h) => h._id === String(doc.hospitalId)) || doc.hospitalId,
    departmentId: departments.find((d) => d._id === String(doc.departmentId)) || doc.departmentId,
    doctorId: doctors.find((d) => d._id === String(doc.doctorId)) || doc.doctorId,
    async save() {
      Object.assign(doc, {
        status: this.status,
        workingDays: this.workingDays,
        startTime: this.startTime,
        endTime: this.endTime,
        breakStartTime: this.breakStartTime,
        breakEndTime: this.breakEndTime,
        slotDuration: this.slotDuration,
        consultationFee: this.consultationFee,
        effectiveStartDate: this.effectiveStartDate,
        effectiveEndDate: this.effectiveEndDate,
        notes: this.notes,
        updatedBy: this.updatedBy,
      });
      return doc;
    },
  });

  const hydrateLeave = (doc) => ({
    ...doc,
    hospitalId: hospitals.find((h) => h._id === String(doc.hospitalId)) || doc.hospitalId,
    departmentId: departments.find((d) => d._id === String(doc.departmentId)) || doc.departmentId,
    doctorId: doctors.find((d) => d._id === String(doc.doctorId)) || doc.doctorId,
    async save() {
      Object.assign(doc, {
        status: this.status,
        reviewedBy: this.reviewedBy,
        reviewedAt: this.reviewedAt,
        reviewNote: this.reviewNote,
      });
      return doc;
    },
  });

  context.mock.method(User, "findById", (id) => queryResult(users.get(String(id)) || null));
  context.mock.method(Patient, "findOne", async () => ({ _id: patientId, user: patientUserId }));
  context.mock.method(Patient, "findById", () => queryResult({ user: patientUserId }));
  context.mock.method(Hospital, "find", () => queryResult(hospitals));
  context.mock.method(Hospital, "findOne", (q) => queryResult(hospitals.find((h) => h._id === String(q._id)) || null));
  context.mock.method(Hospital, "findById", (id) => queryResult(hospitals.find((h) => h._id === String(id)) || null));
  context.mock.method(Department, "find", (q = {}) => queryResult(departments.filter((d) => !q.hospital || String(d.hospital) === String(q.hospital))));
  context.mock.method(Department, "findOne", (q) => queryResult(departments.find((d) => d._id === String(q._id) && (!q.hospital || String(d.hospital) === String(q.hospital))) || null));
  context.mock.method(Doctor, "find", (q = {}) => queryResult(doctors.filter((doc) => !q.hospital || String(doc.hospital._id) === String(q.hospital))));
  context.mock.method(Doctor, "findOne", (q = {}) => {
    const found = doctors.find((d) => (
      (!q._id || d._id === String(q._id))
      && (!q.user || d.user === String(q.user))
    ));
    if (!found) return queryResult(null);
    return queryResult({
      ...found,
      hospital: hospitals[0],
      department: departments[0],
    });
  });
  context.mock.method(Doctor, "findById", (id) => queryResult(doctors.find((d) => d._id === String(id)) || null));
  context.mock.method(AuditLog, "create", async () => ({}));
  context.mock.method(Notification, "create", async () => ({}));
  context.mock.method(Notification, "insertMany", async () => []);

  context.mock.method(DoctorSchedule, "find", (q = {}) => {
    const matches = scheduleStore.filter((s) => {
      if (q.doctorId && String(s.doctorId) !== String(q.doctorId)) return false;
      if (q.hospitalId && String(s.hospitalId) !== String(q.hospitalId)) return false;
      if (q.status && s.status !== q.status) return false;
      if (q._id?.$ne && String(s._id) === String(q._id.$ne)) return false;
      if (q.effectiveStartDate?.$lte && new Date(s.effectiveStartDate) > new Date(q.effectiveStartDate.$lte)) return false;
      return true;
    }).map(hydrateSchedule);
    return queryResult(matches);
  });
  context.mock.method(DoctorSchedule, "countDocuments", async (q = {}) => scheduleStore.filter((s) => (!q.status || s.status === q.status) && (!q.hospitalId || String(s.hospitalId) === String(q.hospitalId))).length);
  context.mock.method(DoctorSchedule, "create", async (data) => {
    const record = { _id: new Types.ObjectId().toString(), ...data };
    scheduleStore.push(record);
    return record;
  });
  context.mock.method(DoctorSchedule, "findById", (id) => {
    const found = scheduleStore.find((s) => s._id === String(id));
    return queryResult(found ? hydrateSchedule(found) : null);
  });

  context.mock.method(DoctorLeave, "find", (q = {}) => {
    const matches = leaveStore.filter((l) => {
      if (q.doctorId?.$in && !q.doctorId.$in.map(String).includes(String(l.doctorId))) return false;
      else if (q.doctorId && !q.doctorId.$in && String(l.doctorId) !== String(q.doctorId)) return false;
      if (q.hospitalId && String(l.hospitalId) !== String(q.hospitalId)) return false;
      if (q.status?.$in && !q.status.$in.includes(l.status)) return false;
      else if (typeof q.status === "string" && l.status !== q.status) return false;
      if (q.startDate?.$lte && new Date(l.startDate) > new Date(q.startDate.$lte)) return false;
      if (q.endDate?.$gte && new Date(l.endDate) < new Date(q.endDate.$gte)) return false;
      return true;
    }).map(hydrateLeave);
    return queryResult(matches);
  });
  context.mock.method(DoctorLeave, "countDocuments", async (q = {}) => leaveStore.filter((l) => !q.status || l.status === q.status).length);
  context.mock.method(DoctorLeave, "create", async (data) => {
    const record = { _id: new Types.ObjectId().toString(), ...data };
    leaveStore.push(record);
    return record;
  });
  context.mock.method(DoctorLeave, "findById", (id) => {
    const found = leaveStore.find((l) => l._id === String(id));
    return queryResult(found ? hydrateLeave(found) : null);
  });

  context.mock.method(HospitalHoliday, "find", (q = {}) => {
    const matches = holidayStore.filter((h) => {
      if (q.isActive !== undefined && h.isActive !== q.isActive) return false;
      if (q.hospitalId && String(h.hospitalId) !== String(q.hospitalId)) return false;
      return true;
    }).map((h) => ({ ...h, hospitalId: hospitals.find((ho) => ho._id === String(h.hospitalId)) || h.hospitalId }));
    return queryResult(matches);
  });
  context.mock.method(HospitalHoliday, "findOne", async (q = {}) => holidayStore.find((h) => h.isActive && String(h.hospitalId) === String(q.hospitalId) && h.date.toISOString().slice(0, 10) === q.date.toISOString().slice(0, 10)) || null);
  context.mock.method(HospitalHoliday, "countDocuments", async () => holidayStore.filter((h) => h.isActive).length);
  context.mock.method(HospitalHoliday, "create", async (data) => {
    const record = { _id: new Types.ObjectId().toString(), ...data };
    holidayStore.push(record);
    return record;
  });
  context.mock.method(HospitalHoliday, "findById", (id) => queryResult(holidayStore.find((h) => h._id === String(id)) || null));

  context.mock.method(DoctorAvailability, "find", (q = {}) => queryResult(availabilityStore.filter((a) => String(a.doctor) === String(q.doctor))));
  context.mock.method(DoctorAvailability, "findOne", async (q = {}) => availabilityStore.find((a) => String(a.doctor) === String(q.doctor) && a.date.toISOString().slice(0, 10) === q.date.toISOString().slice(0, 10)) || null);
  context.mock.method(DoctorAvailability, "create", async (data) => {
    const exists = availabilityStore.some(
      (a) => String(a.doctor) === String(data.doctor) && a.date.toISOString().slice(0, 10) === data.date.toISOString().slice(0, 10),
    );
    if (exists) {
      const dupErr = new Error("Duplicate DoctorAvailability day");
      dupErr.code = 11000;
      throw dupErr;
    }
    const record = { _id: new Types.ObjectId().toString(), ...data };
    availabilityStore.push(record);
    return record;
  });
  context.mock.method(DoctorAvailability, "updateOne", async (q, update) => {
    const day = availabilityStore.find((a) => String(a._id) === String(q._id) || (String(a.doctor) === String(q.doctor) && a.date?.toISOString().slice(0, 10) === q.date?.toISOString().slice(0, 10)));
    if (!day) return { modifiedCount: 0 };
    if (update.$push?.slots?.$each) {
      day.slots.push(...update.$push.slots.$each);
    }
    if (update.$set && q.slots?.$elemMatch) {
      const slotItem = day.slots.find((s) => s.startAt === q.slots.$elemMatch.startAt && String(s.appointment) === String(q.slots.$elemMatch.appointment));
      if (slotItem) {
        slotItem.isBooked = update.$set["slots.$.isBooked"];
        slotItem.appointment = update.$set["slots.$.appointment"];
      }
    }
    return { modifiedCount: 1 };
  });
  context.mock.method(DoctorAvailability, "findOneAndUpdate", async (q, update) => {
    const day = availabilityStore.find((a) => (
      String(a.doctor) === String(q.doctor)
      && a.date.toISOString().slice(0, 10) === q.date.toISOString().slice(0, 10)
      && !a.isBlocked
    ));
    if (!day) return null;
    const slotItem = day.slots.find((s) => s.startAt === q.slots.$elemMatch.startAt && !s.isBooked);
    if (!slotItem) return null;
    slotItem.isBooked = true;
    slotItem.appointment = update.$set["slots.$.appointment"];
    return day;
  });
  context.mock.method(Payment, "create", async (data) => ({ _id: new Types.ObjectId().toString(), ...data }));
  context.mock.method(Payment, "deleteOne", async () => ({ deletedCount: 0 }));

  context.mock.method(ClinicQueue, "findOneAndUpdate", async () => {
    queueCounter += 1;
    return { lastToken: queueCounter, isPaused: false };
  });
  context.mock.method(ClinicQueue, "findOne", async () => ({ isPaused: false, lastToken: queueCounter }));

  context.mock.method(Appointment, "find", (q = {}) => {
    if (q.$or) return queryResult([]);
    return queryResult(appointmentStore.filter((a) => (
      (!q.doctor || String(a.doctor) === String(q.doctor))
      && (!q.status?.$in || q.status.$in.includes(a.status))
    )));
  });
  context.mock.method(Appointment, "countDocuments", async () => 0);
  context.mock.method(Appointment, "create", async (data) => {
    if (appointmentStore.some((a) => a.activeSlotKey === data.activeSlotKey)) {
      const dupErr = new Error("Duplicate activeSlotKey");
      dupErr.code = 11000;
      dupErr.keyPattern = { activeSlotKey: 1 };
      throw dupErr;
    }
    const appt = { ...data };
    appointmentStore.push(appt);
    return appt;
  });
  context.mock.method(Appointment, "findById", (id) => queryResult(appointmentStore.find((a) => String(a._id) === String(id)) || null));

  const app = express();
  app.use(express.json());
  app.locals.io = { to: () => ({ emit() {} }) };
  app.use("/api/schedules", schedulesRouter);
  app.use("/api/appointments", appointmentsRouter);
  app.use(errorHandler);

  const server = await new Promise((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}/api`;
  const tokenFor = (sub) => jwt.sign({ sub }, process.env.JWT_SECRET);

  try {
    const mondayDate = nextWeekdayDate(1, 7);
    const tuesdayObj = new Date(`${mondayDate}T00:00:00.000Z`);
    tuesdayObj.setUTCDate(tuesdayObj.getUTCDate() + 1);
    const tuesdayDate = tuesdayObj.toISOString().slice(0, 10);
    const wednesdayObj = new Date(`${mondayDate}T00:00:00.000Z`);
    wednesdayObj.setUTCDate(wednesdayObj.getUTCDate() + 2);
    const wednesdayDate = wednesdayObj.toISOString().slice(0, 10);

    // 1. Hospital Admin A creates a Monday-Wednesday schedule (09:00-12:00, break 10:00-11:00, 30m)
    const createRes = await fetch(`${baseUrl}/schedules`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${tokenFor(hospAdminAId)}` },
      body: JSON.stringify({
        departmentId: deptAId,
        doctorId: doctorAId,
        scheduleType: "regular",
        workingDays: ["monday", "tuesday", "wednesday"],
        startTime: "09:00",
        endTime: "12:00",
        breakStartTime: "10:00",
        breakEndTime: "11:00",
        slotDuration: 30,
        consultationFee: 900,
        effectiveStartDate: mondayDate,
      }),
    });
    assert.equal(createRes.status, 201);

    // 2. Overlapping schedule for the same doctor is rejected with 409
    const overlapRes = await fetch(`${baseUrl}/schedules`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${tokenFor(hospAdminAId)}` },
      body: JSON.stringify({
        departmentId: deptAId,
        doctorId: doctorAId,
        scheduleType: "opd",
        workingDays: ["monday"],
        startTime: "11:00",
        endTime: "13:00",
        slotDuration: 30,
        consultationFee: 900,
        effectiveStartDate: mondayDate,
      }),
    });
    assert.equal(overlapRes.status, 409);
    const overlapBody = await overlapRes.json();
    assert.ok(overlapBody.details?.conflicts?.length > 0);

    // 3. Hospital Admin B cannot view or create schedules for Hospital A (403)
    const crossHospitalRes = await fetch(`${baseUrl}/schedules?hospitalId=${hospitalAId}`, {
      headers: { authorization: `Bearer ${tokenFor(hospAdminBId)}` },
    });
    assert.equal(crossHospitalRes.status, 403);

    // 4. Generated slots exclude break (09:00, 09:30, 11:00, 11:30)
    const slotsRes = await fetch(`${baseUrl}/schedules/slots?doctorId=${doctorAId}&date=${mondayDate}`);
    assert.equal(slotsRes.status, 200);
    const slotsBody = await slotsRes.json();
    assert.deepEqual(
      slotsBody.availability[0].slots.map((s) => s.startAt),
      ["09:00", "09:30", "11:00", "11:30"],
    );

    // 5. Doctor submits a full-day leave for Tuesday -> Hospital Admin A approves -> Tuesday slots become unavailable
    const leaveReqRes = await fetch(`${baseUrl}/schedules/leaves`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${tokenFor(docUserId)}` },
      body: JSON.stringify({
        leaveType: "full_day",
        startDate: tuesdayDate,
        endDate: tuesdayDate,
        reason: "Medical conference attendance",
      }),
    });
    assert.equal(leaveReqRes.status, 201);
    const leaveId = (await leaveReqRes.json()).leave._id;

    const approveLeaveRes = await fetch(`${baseUrl}/schedules/leaves/${leaveId}/review`, {
      method: "PATCH",
      headers: { "content-type": "application/json", authorization: `Bearer ${tokenFor(hospAdminAId)}` },
      body: JSON.stringify({ status: "approved", reviewNote: "Approved by medical director" }),
    });
    assert.equal(approveLeaveRes.status, 200);

    const tuesdaySlotsRes = await fetch(`${baseUrl}/schedules/slots?doctorId=${doctorAId}&date=${tuesdayDate}`);
    const tuesdaySlotsBody = await tuesdaySlotsRes.json();
    assert.equal(tuesdaySlotsBody.availability[0].isBlocked, true);
    assert.equal(tuesdaySlotsBody.availability[0].slots.every((s) => s.isBooked && s.status === "leave"), true);

    // 6. Concurrent booking of 09:00 on Monday -> only 1 succeeds (201) and 1 fails (409)
    const patientDetails = {
      fullName: "Rohan Mehta",
      phone: "9876543210",
      email: "rohan@example.com",
      age: 32,
      addressType: "home",
      address: {
        houseNumber: "10",
        street: "MG Road",
        locality: "Indiranagar",
        city: "Bengaluru",
        state: "Karnataka",
        postalCode: "560038",
        country: "India",
      },
      locationConsent: false,
    };
    const bookSlot = () => fetch(`${baseUrl}/appointments`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${tokenFor(patientUserId)}` },
      body: JSON.stringify({
        doctorId: doctorAId,
        date: mondayDate,
        slot: "09:00",
        paymentMethod: "cash-at-hospital",
        patientDetails,
      }),
    });
    const concurrentResults = await Promise.all([bookSlot(), bookSlot()]);
    assert.deepEqual(concurrentResults.map((r) => r.status).sort(), [201, 409]);

    // Sequential duplicate booking of the same slot is also rejected (409) and slot shows booked
    const duplicateBookRes = await bookSlot();
    assert.equal(duplicateBookRes.status, 409);
    const mondayAfterSlots = await (await fetch(`${baseUrl}/schedules/slots?doctorId=${doctorAId}&date=${mondayDate}`)).json();
    const bookedSlotEntry = mondayAfterSlots.availability[0].slots.find((s) => s.startAt === "09:00");
    assert.equal(bookedSlotEntry.isBooked, true);
    assert.equal(bookedSlotEntry.status, "booked");

    // 7. Hospital holiday blocks all slots on Wednesday
    const holidayRes = await fetch(`${baseUrl}/schedules/holidays`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${tokenFor(hospAdminAId)}` },
      body: JSON.stringify({
        name: "Annual Hospital Foundation Day",
        date: wednesdayDate,
        holidayType: "hospital",
      }),
    });
    assert.equal(holidayRes.status, 201);

    const wedSlotsRes = await fetch(`${baseUrl}/schedules/slots?doctorId=${doctorAId}&date=${wednesdayDate}`);
    const wedSlotsBody = await wedSlotsRes.json();
    assert.equal(wedSlotsBody.availability[0].isBlocked, true);
    assert.equal(wedSlotsBody.availability[0].slots.every((s) => s.isBooked && s.status === "holiday"), true);

    // Booking on a holiday is rejected with 409
    const holidayBookRes = await fetch(`${baseUrl}/appointments`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${tokenFor(patientUserId)}` },
      body: JSON.stringify({
        doctorId: doctorAId,
        date: wednesdayDate,
        slot: "09:00",
        paymentMethod: "cash-at-hospital",
        patientDetails,
      }),
    });
    assert.equal(holidayBookRes.status, 409);

    // 8. Dashboard & calendar endpoints work for Super Admin
    const dashRes = await fetch(`${baseUrl}/schedules/dashboard?hospitalId=${hospitalAId}`, {
      headers: { authorization: `Bearer ${tokenFor(superAdminId)}` },
    });
    assert.equal(dashRes.status, 200);
    const dashBody = await dashRes.json();
    assert.equal(dashBody.metrics.totalDoctors, 1);
    assert.equal(dashBody.metrics.totalActiveSchedules, 1);

    const calRes = await fetch(`${baseUrl}/schedules/calendar?view=weekly&date=${mondayDate}`, {
      headers: { authorization: `Bearer ${tokenFor(superAdminId)}` },
    });
    assert.equal(calRes.status, 200);
    const calBody = await calRes.json();
    assert.equal(calBody.doctors.length, 1);
    assert.equal(calBody.dates.length, 7);

    // Verify detectScheduleOverlaps standalone helper
    const detected = await detectScheduleOverlaps({
      doctorId: doctorAId,
      workingDays: ["monday"],
      startTime: "09:30",
      endTime: "10:30",
      effectiveStartDate: mondayDate,
    });
    assert.equal(detected.length, 1);
  } finally {
    await new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
  }
});

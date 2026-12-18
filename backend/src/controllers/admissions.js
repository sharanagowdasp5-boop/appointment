import mongoose from "mongoose";
import {
  AdmissionBooking,
  AuditLog,
  Bed,
  Department,
  Doctor,
  DoctorAvailability,
  Hospital,
  Room,
} from "../models/index.js";
import { AppError, objectId } from "../middleware/index.js";
import { ROOM_TYPES } from "../constants/admissions.js";
import { uploadRoomImage } from "../services/doctor-images.js";
import { hospitalClock, isPastSlot } from "../helpers/time.js";

const roomLabels = {
  general_ward: "General Ward",
  semi_private: "Semi-Private Room",
  private_room: "Private Room",
  deluxe_room: "Deluxe Room",
  icu_room: "ICU Room",
  maternity_room: "Maternity Room",
  pediatric_room: "Pediatric Room",
};

function parseId(value) {
  const parsed = objectId.safeParse(value);
  if (!parsed.success) throw new AppError(400, "A valid ID is required.");
  return parsed.data;
}

function hospitalScope(user, requestedHospital) {
  if (user.role === "hospital_admin" || user.role === "receptionist" || user.role === "nurse") {
    const assigned = user.hospital?.toString();
    if (!assigned) throw new AppError(403, "Your account is not assigned to a hospital.");
    if (requestedHospital && requestedHospital !== assigned) {
      throw new AppError(403, "You can only manage admissions at your assigned hospital.");
    }
    return assigned;
  }
  return requestedHospital;
}

function hospitalFilter(user, requestedHospital) {
  const scope = hospitalScope(user, requestedHospital);
  return scope ? { hospital: scope } : {};
}

function regex(value) {
  return new RegExp(value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
}

async function hospitalAvailability(hospitalIds) {
  if (!hospitalIds.length) return new Map();
  const counts = await Bed.aggregate([
    { $match: { hospital: { $in: hospitalIds } } },
    { $group: {
      _id: { hospital: "$hospital", bedType: "$bedType", status: "$status" },
      count: { $sum: 1 },
      lastUpdatedAt: { $max: "$statusUpdatedAt" },
    } },
  ]);
  const byHospital = new Map();
  for (const { _id, count, lastUpdatedAt } of counts) {
    const key = _id.hospital.toString();
    const summary = byHospital.get(key) || { byType: {}, totalBeds: 0, availableBeds: 0, occupiedBeds: 0, reservedBeds: 0, maintenanceBeds: 0, lastUpdatedAt: null };
    if (lastUpdatedAt && (!summary.lastUpdatedAt || lastUpdatedAt > summary.lastUpdatedAt)) summary.lastUpdatedAt = lastUpdatedAt;
    const type = summary.byType[_id.bedType] || { total: 0, available: 0, occupied: 0, reserved: 0, maintenance: 0 };
    type.total += count;
    type[_id.status] = (type[_id.status] || 0) + count;
    summary.byType[_id.bedType] = type;
    summary.totalBeds += count;
    if (_id.status === "available") summary.availableBeds += count;
    if (_id.status === "occupied") summary.occupiedBeds += count;
    if (_id.status === "reserved") summary.reservedBeds += count;
    if (_id.status === "maintenance") summary.maintenanceBeds += count;
    byHospital.set(key, summary);
  }
  return byHospital;
}

async function roomAvailability(hospitalIds) {
  if (!hospitalIds.length) return new Map();
  const [rooms, beds] = await Promise.all([
    Room.find({ hospital: { $in: hospitalIds }, status: "active" })
      .select("_id hospital roomNumber roomType floor facilities pricePerDay hasAC image updatedAt")
      .sort({ pricePerDay: 1, roomNumber: 1 })
      .lean(),
    Bed.aggregate([
      { $match: { hospital: { $in: hospitalIds }, room: { $ne: null } } },
      { $group: { _id: { room: "$room", status: "$status" }, count: { $sum: 1 } } },
    ]),
  ]);
  const byRoom = new Map();
  for (const item of beds) {
    const id = item._id.room.toString();
    const counts = byRoom.get(id) || { availableBeds: 0, occupiedBeds: 0, reservedBeds: 0, maintenanceBeds: 0, totalBeds: 0 };
    counts.totalBeds += item.count;
    if (item._id.status === "available") counts.availableBeds += item.count;
    if (item._id.status === "occupied") counts.occupiedBeds += item.count;
    if (item._id.status === "reserved") counts.reservedBeds += item.count;
    if (item._id.status === "maintenance") counts.maintenanceBeds += item.count;
    byRoom.set(id, counts);
  }
  const byHospital = new Map();
  for (const room of rooms) {
    const key = room.hospital.toString();
    const entry = byHospital.get(key) || { rooms: [], byType: {} };
    const inventory = byRoom.get(room._id.toString()) || {
      availableBeds: 0, occupiedBeds: 0, reservedBeds: 0, maintenanceBeds: 0, totalBeds: 0,
    };
    const roomItem = {
      ...room,
      roomLabel: roomLabels[room.roomType] || room.roomType,
      ...inventory,
      availability: inventory.availableBeds > 0 ? "available" : "unavailable",
    };
    entry.rooms.push(roomItem);
    const type = entry.byType[room.roomType] || {
      roomType: room.roomType,
      roomLabel: roomLabels[room.roomType] || room.roomType,
      roomCount: 0,
      availableRoomCount: 0,
      availableBedCount: 0,
      pricePerDay: room.pricePerDay,
      facilities: [],
      airConditioning: new Set(),
      lastUpdatedAt: room.updatedAt || null,
    };
    type.roomCount += 1;
    if (inventory.availableBeds > 0) type.availableRoomCount += 1;
    type.availableBedCount += inventory.availableBeds;
    type.pricePerDay = Math.min(type.pricePerDay, room.pricePerDay);
    type.facilities = [...new Set([...type.facilities, ...(room.facilities || [])])];
    type.airConditioning.add(room.hasAC ? "AC" : "Non-AC");
    if (room.updatedAt && (!type.lastUpdatedAt || room.updatedAt > type.lastUpdatedAt)) type.lastUpdatedAt = room.updatedAt;
    entry.byType[room.roomType] = type;
    byHospital.set(key, entry);
  }
  for (const entry of byHospital.values()) {
    entry.roomTypes = Object.values(entry.byType).map((type) => ({
      ...type,
      airConditioning: [...type.airConditioning].join(" / "),
    }));
  }
  return byHospital;
}

function publicHospital(hospital, availability, rooms) {
  const item = typeof hospital.toObject === "function" ? hospital.toObject() : { ...hospital };
  delete item.bedInventory;
  item.availability = availability.get(item._id.toString()) || {
    byType: {}, totalBeds: 0, availableBeds: 0, occupiedBeds: 0, reservedBeds: 0, maintenanceBeds: 0, lastUpdatedAt: null,
  };
  const roomInfo = rooms.get(item._id.toString()) || { rooms: [], byType: {}, roomTypes: [] };
  item.roomTypes = roomInfo.roomTypes;
  if (!item.contactDetailsVerified) {
    delete item.address;
    delete item.phone;
    delete item.email;
    delete item.workingHours;
    delete item.emergencyPhone;
    delete item.socialLinks;
  }
  return item;
}

async function availableDoctorsForHospitals(hospitalIds) {
  if (!hospitalIds.length) return [];
  const doctors = await Doctor.find({
    hospital: { $in: hospitalIds },
    isActive: true,
    approvalStatus: "approved",
  })
    .select("name speciality image degree experience hospital")
    .populate("hospital", "timeZone")
    .sort({ name: 1 })
    .lean();
  if (!doctors.length) return [];

  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const scheduleEnd = new Date(today);
  scheduleEnd.setUTCDate(scheduleEnd.getUTCDate() + 31);
  const scheduleStart = new Date(today);
  scheduleStart.setUTCDate(scheduleStart.getUTCDate() - 1);
  const schedules = await DoctorAvailability.find({
    doctor: { $in: doctors.map(({ _id }) => _id) },
    date: { $gte: scheduleStart, $lte: scheduleEnd },
    isBlocked: false,
    "slots.isBooked": false,
  }).select("doctor date slots.startAt slots.isBooked").sort({ date: 1 }).lean();
  const doctorsById = new Map(doctors.map((doctor) => [doctor._id.toString(), doctor]));
  const schedulesByDoctor = new Map();
  for (const schedule of schedules) {
    const doctor = doctorsById.get(schedule.doctor.toString());
    if (!doctor) continue;
    const timeZone = doctor.hospital?.timeZone || "Asia/Kolkata";
    if (schedule.date.toISOString().slice(0, 10) < hospitalClock(timeZone).date) continue;
    const openSlots = schedule.slots
      .filter((slot) => !slot.isBooked && !isPastSlot(schedule.date, slot.startAt, timeZone))
      .map((slot) => ({ date: schedule.date, startAt: slot.startAt }));
    schedulesByDoctor.set(doctor._id.toString(), [
      ...(schedulesByDoctor.get(doctor._id.toString()) || []),
      ...openSlots,
    ]);
  }
  return doctors.flatMap((doctor) => {
    const upcomingAvailability = schedulesByDoctor.get(doctor._id.toString()) || [];
    if (!upcomingAvailability.length) return [];
    return [{
      ...doctor,
      upcomingAvailability: upcomingAvailability.slice(0, 5),
    }];
  });
}

export async function listPatientHospitals(request, response) {
  const { q, city, specialty, ownership, type, page: pageNumber, pageSize: requestedPageSize, sortOrder } = request.validatedQuery;
  const filter = { isActive: true, contactDetailsVerified: true };
  if (type) filter.hospitalType = type;
  if (ownership) filter.ownership = ownership;
  if (q) {
    filter.$or = [
      { name: regex(q) },
      { "address.city": regex(q) },
      { "address.region": regex(q) },
    ];
  }
  if (city) filter["address.city"] = regex(city);
  if (specialty) {
    const expression = regex(specialty);
    const [departmentHospitals, doctorHospitals] = await Promise.all([
      Department.distinct("hospital", {
        isActive: true,
        $or: [{ name: expression }, { specialties: expression }],
      }),
      Doctor.distinct("hospital", {
        isActive: true,
        approvalStatus: "approved",
        $or: [{ speciality: expression }, { specialties: expression }],
      }),
    ]);
    filter._id = { $in: [...new Set([...departmentHospitals, ...doctorHospitals].map(String))] };
  }
  const paginated = pageNumber !== undefined || requestedPageSize !== undefined;
  const page = pageNumber || 1;
  const pageSize = requestedPageSize || 20;
  const sortDirection = sortOrder === "desc" ? -1 : 1;
  let hospitalQuery = Hospital.find(filter).sort({ name: sortDirection, _id: 1 });
  if (paginated) hospitalQuery = hospitalQuery.skip((page - 1) * pageSize).limit(pageSize);
  const [hospitals, total] = await Promise.all([
    hospitalQuery.lean(),
    paginated ? Hospital.countDocuments(filter) : Promise.resolve(null),
  ]);
  const ids = hospitals.map(({ _id }) => _id);
  const [availability, rooms, departments, doctors] = await Promise.all([
    hospitalAvailability(ids),
    roomAvailability(ids),
    Department.find({ hospital: { $in: ids }, isActive: true })
      .select("name specialties hospital")
      .sort({ name: 1 })
      .lean(),
    availableDoctorsForHospitals(ids),
  ]);
  const departmentsByHospital = new Map();
  for (const department of departments) {
    const key = department.hospital.toString();
    departmentsByHospital.set(key, [...(departmentsByHospital.get(key) || []), department]);
  }
  const doctorsByHospital = new Map();
  for (const doctor of doctors) {
    const key = doctor.hospital?._id?.toString() || doctor.hospital?.toString();
    if (!key) continue;
    doctorsByHospital.set(key, [...(doctorsByHospital.get(key) || []), doctor]);
  }
  const result = {
    generatedAt: new Date().toISOString(),
    hospitals: hospitals.map((hospital) => {
      const item = publicHospital(hospital, availability, rooms);
      item.departments = departmentsByHospital.get(hospital._id.toString()) || [];
      item.availableDoctors = (doctorsByHospital.get(hospital._id.toString()) || []).slice(0, 6);
      return item;
    }),
  };
  if (paginated) {
    result.page = page;
    result.pageSize = pageSize;
    result.total = total;
    result.totalPages = Math.ceil(total / pageSize);
  }
  return response.json(result);
}

export async function getPatientHospital(request, response) {
  const id = parseId(request.params.id);
  const hospital = await Hospital.findOne({ _id: id, isActive: true, contactDetailsVerified: true }).lean();
  if (!hospital) throw new AppError(404, "Hospital was not found.");
  const [availability, rooms, departments, doctors] = await Promise.all([
    hospitalAvailability([hospital._id]),
    roomAvailability([hospital._id]),
    Department.find({ hospital: hospital._id, isActive: true }).select("name description image specialties").sort({ name: 1 }).lean(),
    availableDoctorsForHospitals([hospital._id]),
  ]);
  const value = publicHospital(hospital, availability, rooms);
  value.departments = departments;
  value.doctors = doctors;
  return response.json({ hospital: value });
}

export async function listRooms(request, response) {
  const { hospital: hospitalId, roomType } = request.validatedQuery;
  const scope = hospitalScope(request.user, hospitalId);
  const filter = { ...(scope ? { hospital: scope } : {}), ...(roomType ? { roomType } : {}) };
  const rooms = await Room.find(filter).populate("hospital", "name address.city").sort({ hospital: 1, roomType: 1, roomNumber: 1 }).lean();
  const [inventory] = rooms.length ? await Room.aggregate([
    { $match: { _id: { $in: rooms.map(({ _id }) => _id) } } },
    { $lookup: { from: "beds", localField: "_id", foreignField: "room", as: "beds" } },
    { $project: {
      _id: 1,
      totalBeds: { $size: "$beds" },
      availableBeds: { $size: { $filter: { input: "$beds", as: "bed", cond: { $eq: ["$$bed.status", "available"] } } } },
      occupiedBeds: { $size: { $filter: { input: "$beds", as: "bed", cond: { $eq: ["$$bed.status", "occupied"] } } } },
      reservedBeds: { $size: { $filter: { input: "$beds", as: "bed", cond: { $eq: ["$$bed.status", "reserved"] } } } },
      maintenanceBeds: { $size: { $filter: { input: "$beds", as: "bed", cond: { $eq: ["$$bed.status", "maintenance"] } } } },
    } },
  ]) : [];
  const counts = new Map((inventory || []).map((item) => [item._id.toString(), item]));
  return response.json({
    generatedAt: new Date().toISOString(),
    rooms: rooms.map((room) => {
      const current = counts.get(room._id.toString()) || { totalBeds: 0, availableBeds: 0, occupiedBeds: 0, reservedBeds: 0, maintenanceBeds: 0 };
      return {
        ...room,
        roomLabel: roomLabels[room.roomType] || room.roomType,
        ...current,
        availability: current.availableBeds > 0 ? "available" : "unavailable",
      };
    }),
  });
}

export async function createRoom(request, response) {
  const hospitalId = hospitalScope(request.user, request.body.hospital);
  if (!await Hospital.exists({ _id: hospitalId, isActive: true })) throw new AppError(404, "An active hospital was not found.");
  const room = await Room.create({ ...request.body, hospital: hospitalId });
  await AuditLog.create({
    actor: request.user._id,
    action: "room.created",
    resourceType: "Room",
    resourceId: room._id,
    metadata: { hospitalId: hospitalId.toString(), roomNumber: room.roomNumber, roomType: room.roomType },
  });
  return response.status(201).json({ room });
}

export async function updateRoom(request, response) {
  const id = parseId(request.params.id);
  const existingRoom = await Room.findOne({ _id: id, ...hospitalFilter(request.user) });
  if (!existingRoom) throw new AppError(404, "Room was not found.");
  if (request.body.status && request.body.status !== "active"
    && await Bed.exists({ room: id, status: { $in: ["available", "occupied", "reserved"] } })) {
    throw new AppError(409, "A room with available, occupied, or reserved beds cannot be deactivated.");
  }
  const room = await Room.findOneAndUpdate(
    { _id: id, ...hospitalFilter(request.user) },
    { $set: request.body },
    { new: true, runValidators: true },
  );
  if (!room) throw new AppError(404, "Room was not found.");
  await AuditLog.create({
    actor: request.user._id,
    action: "room.updated",
    resourceType: "Room",
    resourceId: room._id,
    metadata: { changedFields: Object.keys(request.body) },
  });
  return response.json({ room });
}

export async function uploadRoomImageHandler(request, response) {
  const room = await Room.findOne({ _id: parseId(request.params.id), ...hospitalFilter(request.user) });
  if (!room) throw new AppError(404, "Room was not found.");
  room.image = await uploadRoomImage(request.file, room._id.toString());
  await room.save();
  await AuditLog.create({ actor: request.user._id, action: "room.image_updated", resourceType: "Room", resourceId: room._id });
  return response.json({ room });
}

function staffHospitalFilter(user) {
  const filter = {};
  const scope = hospitalScope(user);
  if (scope) filter.hospital = scope;
  return filter;
}

export async function listMyBookings(request, response) {
  const bookings = await AdmissionBooking.find({ patient: request.patient._id })
    .sort({ createdAt: -1 })
    .populate("hospital", "name image address.city address.region phone contactDetailsVerified")
    .populate({ path: "room", select: "roomNumber roomType floor image" })
    .populate({ path: "bed", select: "bedNumber bedType ward floor" })
    .lean();
  const safeBookings = bookings.map((booking) => {
    if (booking.hospital && !booking.hospital.contactDetailsVerified) {
      delete booking.hospital.address;
      delete booking.hospital.phone;
    }
    if (booking.status !== "confirmed" && booking.status !== "completed") {
      delete booking.room;
      delete booking.bed;
    }
    return booking;
  });
  return response.json({ bookings: safeBookings });
}

export async function listStaffBookings(request, response) {
  const { status, hospital } = request.validatedQuery;
  const scope = hospitalScope(request.user, hospital);
  const filter = { ...(scope ? { hospital: scope } : {}), ...(status ? { status } : {}) };
  const bookings = await AdmissionBooking.find(filter)
    .sort({ createdAt: -1 })
    .limit(200)
    .populate({ path: "patient", select: "user phone age gender", populate: { path: "user", select: "name email phone" } })
    .populate("hospital", "name")
    .populate("room", "roomNumber roomType floor")
    .populate("bed", "bedNumber bedType ward floor")
    .lean();
  const hospitalIds = [...new Set(bookings.map((booking) => booking.hospital?._id?.toString()).filter(Boolean))];
  const matchingBeds = hospitalIds.length ? await Bed.aggregate([
    { $match: { hospital: { $in: hospitalIds.map((id) => new mongoose.Types.ObjectId(id)) }, status: "available", room: { $ne: null } } },
    { $lookup: { from: "rooms", localField: "room", foreignField: "_id", as: "roomDetails" } },
    { $unwind: "$roomDetails" },
    { $match: { "roomDetails.status": "active" } },
    { $group: { _id: { hospital: "$hospital", roomType: "$roomDetails.roomType", bedType: "$bedType" }, count: { $sum: 1 } } },
  ]) : [];
  const bedCounts = new Map(matchingBeds.map(({ _id, count }) => [
    `${_id.hospital.toString()}:${_id.roomType}:${_id.bedType}`,
    count,
  ]));
  return response.json({
    bookings: bookings.map((booking) => ({
      ...booking,
      currentAvailableBeds: bedCounts.get(
        `${booking.hospital?._id?.toString()}:${booking.roomType}:${booking.bedType}`,
      ) || 0,
    })),
  });
}

function asDate(value) {
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.valueOf()) || date.toISOString().slice(0, 10) !== value) {
    throw new AppError(400, "Enter a valid admission date.");
  }
  return date;
}

export async function createBooking(request, response) {
  const hospitalId = request.body.hospital;
  const hospital = await Hospital.findOne({ _id: hospitalId, isActive: true }).select("name timeZone");
  if (!hospital) throw new AppError(404, "An active hospital was not found.");
  const admissionDate = asDate(request.body.requestedAdmissionDate);
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: hospital.timeZone || "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  if (request.body.requestedAdmissionDate < today) throw new AppError(400, "Admission date cannot be in the past.");
  const dischargeDate = request.body.estimatedDischargeDate ? asDate(request.body.estimatedDischargeDate) : null;
  if (dischargeDate && dischargeDate <= admissionDate) throw new AppError(400, "Estimated discharge must be after the admission date.");
  const room = await Room.findOne({ hospital: hospitalId, roomType: request.body.roomType, status: "active" })
    .sort({ pricePerDay: 1 })
    .select("pricePerDay");
  if (!room) throw new AppError(409, "This hospital has not configured the selected room category yet.");
  const days = dischargeDate ? Math.max(1, Math.ceil((dischargeDate - admissionDate) / 86400000)) : 1;
  const patientName = request.body.patientName || request.user.name;
  const patientPhone = request.body.patientPhone || request.patient.phone || request.user.phone;
  if (!patientPhone) throw new AppError(400, "Add a contact phone number to your profile before requesting admission.");
  const booking = await AdmissionBooking.create({
    patient: request.patient._id,
    hospital: hospitalId,
    roomType: request.body.roomType,
    bedType: request.body.bedType,
    requestedAdmissionDate: admissionDate,
    estimatedDischargeDate: dischargeDate,
    admissionReason: request.body.admissionReason,
    estimatedCost: room.pricePerDay * days,
    patientDetails: { name: patientName, phone: patientPhone },
    status: "pending",
    statusHistory: [{ status: "pending", changedBy: request.user._id, note: "Patient requested admission." }],
  });
  return response.status(201).json({ booking });
}

async function withTransaction(handler) {
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await handler(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}

async function writeAdmissionAudit(session, user, action, booking, details = {}) {
  await AuditLog.create([{
    actor: user._id,
    action,
    resourceType: "AdmissionBooking",
    resourceId: booking._id,
    metadata: { bookingId: booking.bookingId, hospitalId: booking.hospital.toString(), ...details },
  }], { session });
}

async function findStaffBooking(session, user, id) {
  const booking = await AdmissionBooking.findOne({ _id: id, ...staffHospitalFilter(user) }).session(session);
  if (!booking) throw new AppError(404, "Admission request was not found.");
  return booking;
}

export async function changeBookingStatus(request, response) {
  const id = parseId(request.params.id);
  const { status, note } = request.body;
  const result = await withTransaction(async (session) => {
    const booking = await findStaffBooking(session, request.user, id);
    if (!["pending", "under_review", "approved"].includes(booking.status)) {
      throw new AppError(409, "This admission request can no longer be changed.");
    }
    if (booking.status === "approved" && booking.bed) {
      const released = await Bed.findOneAndUpdate(
        { _id: booking.bed, status: "reserved", admissionBooking: booking._id },
        { $set: { status: "available", admissionBooking: null, statusUpdatedAt: new Date() } },
        { new: true, session },
      );
      if (!released) throw new AppError(409, "The reserved bed changed; refresh the request before changing its status.");
      booking.bed = null;
      booking.room = null;
    }
    booking.status = status;
    booking.statusHistory.push({ status, changedBy: request.user._id, note });
    await booking.save({ session });
    await writeAdmissionAudit(session, request.user, `admission.${status}`, booking, { note });
    return booking;
  });
  return response.json({ booking: result });
}

export async function approveBooking(request, response) {
  const id = parseId(request.params.id);
  const booking = await withTransaction(async (session) => {
    const item = await findStaffBooking(session, request.user, id);
    if (!["pending", "under_review"].includes(item.status)) {
      throw new AppError(409, "Only pending or reviewed admission requests can be approved.");
    }
    const rooms = await Room.find({
      hospital: item.hospital,
      roomType: item.roomType,
      status: "active",
    }).select("_id").session(session);
    const roomIds = rooms.map(({ _id }) => _id);
    if (!roomIds.length) throw new AppError(409, "No active room is configured for this request.");
    const now = new Date();
    const bed = await Bed.findOneAndUpdate(
      { hospital: item.hospital, room: { $in: roomIds }, bedType: item.bedType, status: "available" },
      { $set: { status: "reserved", admissionBooking: item._id, statusUpdatedAt: now } },
      { new: true, sort: { room: 1, bedNumber: 1 }, session },
    );
    if (!bed) throw new AppError(409, "No matching bed is available now. Refresh availability and review later.");
    item.room = bed.room;
    item.bed = bed._id;
    item.status = "approved";
    item.statusHistory.push({ status: "approved", changedBy: request.user._id, note: "An available bed was temporarily reserved for staff confirmation." });
    await item.save({ session });
    await writeAdmissionAudit(session, request.user, "admission.approved", item, { roomId: bed.room.toString(), bedId: bed._id.toString() });
    return item;
  });
  return response.json({ booking });
}

export async function confirmAdmission(request, response) {
  const id = parseId(request.params.id);
  const booking = await withTransaction(async (session) => {
    const item = await findStaffBooking(session, request.user, id);
    if (item.status !== "approved" || !item.bed) throw new AppError(409, "Approve the request and allocate an available bed before confirming admission.");
    const now = new Date();
    const bed = await Bed.findOneAndUpdate(
      { _id: item.bed, hospital: item.hospital, status: "reserved", admissionBooking: item._id },
      { $set: { status: "occupied", assignedAt: now, statusUpdatedAt: now } },
      { new: true, session },
    );
    if (!bed) throw new AppError(409, "The reserved bed is no longer available for admission.");
    item.status = "confirmed";
    item.statusHistory.push({ status: "confirmed", changedBy: request.user._id, note: "Patient admitted." });
    await item.save({ session });
    await writeAdmissionAudit(session, request.user, "admission.confirmed", item);
    return item;
  });
  return response.json({ booking });
}

export async function dischargeAdmission(request, response) {
  const id = parseId(request.params.id);
  const booking = await withTransaction(async (session) => {
    const item = await findStaffBooking(session, request.user, id);
    if (item.status !== "confirmed" || !item.bed) throw new AppError(409, "Only an admitted patient can be discharged.");
    const now = new Date();
    const bed = await Bed.findOneAndUpdate(
      { _id: item.bed, hospital: item.hospital, status: "occupied", admissionBooking: item._id },
      { $set: { status: "available", admissionBooking: null, assignedAt: null, lastDischargedAt: now, statusUpdatedAt: now } },
      { new: true, session },
    );
    if (!bed) throw new AppError(409, "The assigned bed status changed; discharge could not be completed.");
    item.status = "completed";
    item.statusHistory.push({ status: "completed", changedBy: request.user._id, note: "Patient discharged and bed released." });
    await item.save({ session });
    await writeAdmissionAudit(session, request.user, "admission.discharged", item);
    return item;
  });
  return response.json({ booking });
}

export async function cancelMyBooking(request, response) {
  const id = parseId(request.params.id);
  const booking = await withTransaction(async (session) => {
    const item = await AdmissionBooking.findOne({ _id: id, patient: request.patient._id }).session(session);
    if (!item) throw new AppError(404, "Admission request was not found.");
    if (!["pending", "under_review", "approved"].includes(item.status)) {
      throw new AppError(409, "This admission request can no longer be cancelled.");
    }
    if (item.status === "approved" && item.bed) {
      const released = await Bed.findOneAndUpdate(
        { _id: item.bed, status: "reserved", admissionBooking: item._id },
        { $set: { status: "available", admissionBooking: null, statusUpdatedAt: new Date() } },
        { new: true, session },
      );
      if (!released) throw new AppError(409, "The reserved bed changed; contact the hospital to cancel this request.");
      item.bed = null;
      item.room = null;
    }
    item.status = "cancelled";
    item.statusHistory.push({ status: "cancelled", changedBy: request.user._id, note: "Cancelled by patient." });
    await item.save({ session });
    await writeAdmissionAudit(session, request.user, "admission.cancelled", item);
    return item;
  });
  return response.json({ booking });
}

export function getRoomTypeOptions(_request, response) {
  return response.json({ roomTypes: ROOM_TYPES.map((value) => ({ value, label: roomLabels[value] })) });
}

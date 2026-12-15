import { AuditLog, Bed, Department, Hospital, Room } from "../models/index.js";
import { AppError, objectId } from "../middleware/index.js";
import { BED_STATUSES, BED_TYPES } from "../constants/bed-management.js";

const scopedRoles = ["receptionist", "hospital_admin", "nurse"];

function parseId(value) {
  const parsed = objectId.safeParse(value);
  if (!parsed.success) throw new AppError(400, "A valid ID is required.");
  return parsed.data;
}

function hospitalScope(user, requestedHospital) {
  if (scopedRoles.includes(user.role)) {
    const assignedHospital = user.hospital?.toString();
    if (!assignedHospital) throw new AppError(403, "Your account is not assigned to a hospital.");
    if (requestedHospital && requestedHospital !== assignedHospital) {
      throw new AppError(403, "You can only manage beds at your assigned hospital.");
    }
    return assignedHospital;
  }
  return requestedHospital;
}

function bedFilterForUser(user, requestedHospital) {
  const scope = hospitalScope(user, requestedHospital);
  return scope ? { hospital: scope } : {};
}

async function writeBedAudit(request, action, bed, metadata = {}) {
  await AuditLog.create({
    actor: request.user._id,
    action,
    resourceType: "Bed",
    resourceId: bed._id,
    metadata: {
      hospitalId: bed.hospital.toString(),
      bedNumber: bed.bedNumber,
      ...metadata,
    },
  });
}

async function findBed(request, id) {
  const bed = await Bed.findOne({
    _id: id,
    ...bedFilterForUser(request.user),
  });
  if (!bed) throw new AppError(404, "Bed was not found.");
  return bed;
}

async function assertActiveHospital(hospitalId) {
  if (!await Hospital.exists({ _id: hospitalId, isActive: true })) {
    throw new AppError(404, "An active hospital was not found.");
  }
}

async function assertDepartmentInHospital(departmentId, hospitalId) {
  if (departmentId && !await Department.exists({ _id: departmentId, hospital: hospitalId })) {
    throw new AppError(404, "The selected department does not belong to this hospital.");
  }
}

async function assertRoomInHospital(roomId, hospitalId, bedType) {
  if (!roomId) return;
  const room = await Room.findOne({ _id: roomId, hospital: hospitalId, status: "active" }).select("roomType");
  if (!room) throw new AppError(404, "The selected active room does not belong to this hospital.");
  const expectedType = {
    general_ward: "general",
    semi_private: "semi_private",
    private_room: "private",
    deluxe_room: "private",
    icu_room: "icu",
    maternity_room: "maternity",
    pediatric_room: "pediatric",
  }[room.roomType];
  if (expectedType && bedType !== expectedType) {
    throw new AppError(400, "The bed category must match its room category.");
  }
}

export async function listBedOptions(request, response) {
  const scope = hospitalScope(request.user);
  const hospitalFilter = { isActive: true, ...(scope ? { _id: scope } : {}) };
  const hospitals = await Hospital.find(hospitalFilter).select("_id name").sort({ name: 1 }).lean();
  const hospitalIds = hospitals.map((hospital) => hospital._id);
  const [departments, wards, floors, rooms] = await Promise.all([
    hospitalIds.length
      ? Department.find({ hospital: { $in: hospitalIds } }).select("_id name hospital").sort({ name: 1 }).lean()
      : [],
    Bed.distinct("ward", scope ? { hospital: scope } : {}),
    Bed.distinct("floor", scope ? { hospital: scope } : {}),
    hospitalIds.length
      ? Room.find({ hospital: { $in: hospitalIds }, status: "active" }).select("_id hospital roomNumber roomType floor").sort({ roomNumber: 1 }).lean()
      : [],
  ]);
  return response.json({ hospitals, departments, wards, floors, rooms, bedTypes: BED_TYPES, statuses: BED_STATUSES });
}

export async function listBeds(request, response) {
  const query = request.validatedQuery;
  const filter = bedFilterForUser(request.user, query.hospital);
  if (query.department) filter.department = query.department;
  if (query.ward) filter.ward = query.ward;
  if (query.floor) filter.floor = query.floor;
  if (query.bedType) filter.bedType = query.bedType;
  if (query.status) filter.status = query.status;
  if (query.search) {
    const escapedSearch = query.search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const searchRegex = new RegExp(escapedSearch, "i");
    filter.$or = [
      { bedNumber: searchRegex },
      { ward: searchRegex },
      { floor: searchRegex },
    ];
  }
  const [beds, total, statusCounts] = await Promise.all([
    Bed.find(filter)
      .sort({ hospital: 1, bedNumber: 1 })
      .skip((query.page - 1) * query.pageSize)
      .limit(query.pageSize)
      .populate("hospital", "name")
      .populate("department", "name")
      .populate("room", "roomNumber roomType floor")
      .populate("admissionBooking", "bookingId status")
      .lean(),
    Bed.countDocuments(filter),
    Promise.all(BED_STATUSES.map(async (status) => [status, await Bed.countDocuments({ ...filter, status })])),
  ]);
  const counts = Object.fromEntries(statusCounts);
  return response.json({
    generatedAt: new Date().toISOString(),
    beds,
    page: query.page,
    pageSize: query.pageSize,
    total,
    totalPages: Math.ceil(total / query.pageSize),
    summary: {
      totalBeds: total,
      availableBeds: counts.available || 0,
      occupiedBeds: counts.occupied || 0,
      reservedBeds: counts.reserved || 0,
      cleaningBeds: counts.cleaning || 0,
      maintenanceBeds: counts.maintenance || 0,
      blockedBeds: counts.blocked || 0,
    },
  });
}

export async function createBed(request, response) {
  const hospitalId = hospitalScope(request.user, request.body.hospital);
  await assertActiveHospital(hospitalId);
  await assertDepartmentInHospital(request.body.department, hospitalId);
  await assertRoomInHospital(request.body.room, hospitalId, request.body.bedType);
  const now = new Date();
  const bed = await Bed.create({
    ...request.body,
    hospital: hospitalId,
    statusUpdatedAt: now,
  });
  await writeBedAudit(request, "bed.created", bed, { status: bed.status });
  return response.status(201).json({ bed });
}

export async function updateBed(request, response) {
  const id = parseId(request.params.id);
  const currentBed = await findBed(request, id);
  if (currentBed.admissionBooking) {
    throw new AppError(409, "Beds assigned to an admission request must be managed from the admission workflow.");
  }
  if (request.body.department) await assertDepartmentInHospital(request.body.department, currentBed.hospital);
  const roomId = Object.prototype.hasOwnProperty.call(request.body, "room") ? request.body.room : currentBed.room;
  const bedType = request.body.bedType || currentBed.bedType;
  if (roomId) await assertRoomInHospital(roomId, currentBed.hospital, bedType);
  if (currentBed.status === "occupied" && request.body.status) {
    throw new AppError(409, "Discharge this bed before changing its status.");
  }
  const update = {
    ...request.body,
    ...(request.body.status ? { statusUpdatedAt: new Date() } : {}),
  };
  const updateFilter = { _id: id, ...bedFilterForUser(request.user) };
  if (request.body.status) updateFilter.status = currentBed.status;
  const bed = await Bed.findOneAndUpdate(
    updateFilter,
    { $set: update },
    { new: true, runValidators: true },
  );
  if (!bed) {
    const existing = await Bed.exists({ _id: id, ...bedFilterForUser(request.user) });
    if (!existing) throw new AppError(404, "Bed was not found.");
    throw new AppError(409, "This bed changed while it was being edited. Refresh and try again.");
  }
  await writeBedAudit(request, "bed.updated", bed, { changedFields: Object.keys(request.body) });
  return response.json({ bed });
}

export async function assignBed(request, response) {
  const id = parseId(request.params.id);
  const filter = { _id: id, ...bedFilterForUser(request.user), status: { $in: ["available", "reserved"] }, admissionBooking: null };
  const now = new Date();
  const bed = await Bed.findOneAndUpdate(
    filter,
    { $set: { status: "occupied", assignedAt: now, statusUpdatedAt: now } },
    { new: true, runValidators: true },
  );
  if (!bed) {
    const existing = await Bed.exists({ _id: id, ...bedFilterForUser(request.user) });
    if (!existing) throw new AppError(404, "Bed was not found.");
    throw new AppError(409, "This bed is no longer available for assignment.");
  }
  await writeBedAudit(request, "bed.assigned", bed);
  return response.json({ bed });
}

export async function dischargeBed(request, response) {
  const id = parseId(request.params.id);
  const now = new Date();
  const bed = await Bed.findOneAndUpdate(
    { _id: id, ...bedFilterForUser(request.user), status: "occupied", admissionBooking: null },
    { $set: { status: "available", assignedAt: null, lastDischargedAt: now, statusUpdatedAt: now } },
    { new: true, runValidators: true },
  );
  if (!bed) {
    const existing = await Bed.exists({ _id: id, ...bedFilterForUser(request.user) });
    if (!existing) throw new AppError(404, "Bed was not found.");
    throw new AppError(409, "Only an occupied bed that is not managed by an admission request can be discharged.");
  }
  await writeBedAudit(request, "bed.discharged", bed);
  return response.json({ bed });
}

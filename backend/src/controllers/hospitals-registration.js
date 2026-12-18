import { createHash, randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { AuditLog, Bed, Department, Doctor, Hospital, Room, User } from "../models/index.js";
import { AppError, objectId } from "../middleware/index.js";
import { assignedHospitalId, isPlatformAdminRole } from "../helpers/role-access.js";
import { HOSPITAL_DOCUMENT_LABELS } from "../constants/hospitals.js";
import {
  deleteHospitalDocumentFile,
  readHospitalDocumentBuffer,
  readHospitalMediaFile,
  sanitizeDocumentTitle,
  storeHospitalDocument,
  storeHospitalMediaImage,
} from "../services/hospital-files.js";
import { hospitalDocumentUploadSchema } from "../validators/management.js";

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function parseId(value) {
  const parsed = objectId.safeParse(value);
  if (!parsed.success) throw new AppError(400, "A valid ID is required.");
  return parsed.data;
}

function managedHospitalFilter(user) {
  if (user.role !== "hospital_admin") return {};
  const hospitalId = assignedHospitalId(user);
  if (!hospitalId) throw new AppError(403, "Your administrator account is not assigned to a hospital.");
  return { _id: hospitalId };
}

async function writeAudit(request, action, resourceType, resourceId, metadata = {}) {
  if (mongoose.connection.readyState !== 1 && !AuditLog.create?.mock) return;
  await AuditLog.create({
    actor: request.user._id,
    action,
    resourceType,
    resourceId,
    metadata,
  });
}

function formatWorkingHoursSummary(schedule, fallback = "") {
  if (!schedule) return fallback;
  if (schedule.is24x7) {
    const holidays = schedule.weeklyHolidays?.length ? ` · Closed: ${schedule.weeklyHolidays.join(", ")}` : "";
    return `Open 24/7${schedule.emergencyAvailability ? " · 24/7 Emergency" : ""}${holidays}`;
  }
  const timeRange = schedule.openingTime && schedule.closingTime
    ? `${schedule.openingTime} – ${schedule.closingTime}`
    : fallback;
  const holidays = schedule.weeklyHolidays?.length ? ` · Weekly off: ${schedule.weeklyHolidays.join(", ")}` : "";
  const emergency = schedule.emergencyAvailability ? " · Emergency available" : "";
  return `${timeRange || "Hours configured"}${emergency}${holidays}`;
}

function plainObject(value) {
  if (!value) return {};
  return typeof value.toObject === "function" ? value.toObject() : { ...value };
}

function sanitizeHospitalPayload(body, existing = null) {
  const next = { ...body };
  const existingObj = existing ? plainObject(existing) : {};

  if (next.hospitalName && !next.name) next.name = next.hospitalName;
  if (next.name && !next.hospitalName) next.hospitalName = next.name;

  if (next.registrationNumber !== undefined) {
    const normalizedReg = String(next.registrationNumber || "").trim().toUpperCase();
    next.registrationNumber = normalizedReg || undefined;
  }

  if (next.establishedYear === null) {
    next.establishedYear = undefined;
  }

  if (next.address || existingObj.address) {
    const mergedAddress = { ...(existingObj.address || {}), ...(next.address || {}) };
    if (next.address?.state !== undefined && next.address?.region === undefined) mergedAddress.region = next.address.state;
    if (next.address?.region !== undefined && next.address?.state === undefined) mergedAddress.state = next.address.region;
    if (next.address?.pinCode !== undefined && next.address?.postalCode === undefined) mergedAddress.postalCode = next.address.pinCode;
    if (next.address?.postalCode !== undefined && next.address?.pinCode === undefined) mergedAddress.pinCode = next.address.postalCode;
    if (next.address) next.address = mergedAddress;
  }

  if (next.contact || next.phone !== undefined || next.email !== undefined || next.emergencyPhone !== undefined) {
    const mergedContact = { ...(existingObj.contact || {}), ...(next.contact || {}) };
    if (next.contact?.officialPhone !== undefined && next.phone === undefined) next.phone = next.contact.officialPhone;
    if (next.phone !== undefined && next.contact?.officialPhone === undefined) mergedContact.officialPhone = next.phone;
    if (next.contact?.officialEmail !== undefined && next.email === undefined) next.email = next.contact.officialEmail;
    if (next.email !== undefined && next.contact?.officialEmail === undefined) mergedContact.officialEmail = next.email;
    if (next.contact?.emergencyContactNumber !== undefined && next.emergencyPhone === undefined) {
      next.emergencyPhone = next.contact.emergencyContactNumber;
    }
    if (next.emergencyPhone !== undefined && next.contact?.emergencyContactNumber === undefined) {
      mergedContact.emergencyContactNumber = next.emergencyPhone;
    }
    next.contact = mergedContact;
  }

  if (next.capacity && existingObj.capacity) {
    next.capacity = { ...existingObj.capacity, ...next.capacity };
  }

  if (next.workingHoursSchedule) {
    const mergedSchedule = { ...(existingObj.workingHoursSchedule || {}), ...next.workingHoursSchedule };
    next.workingHoursSchedule = mergedSchedule;
    if (mergedSchedule.emergencyAvailability === true && next.hasEmergencyDepartment === undefined) {
      next.hasEmergencyDepartment = true;
    }
    if (!next.workingHours) {
      next.workingHours = formatWorkingHoursSummary(mergedSchedule, existingObj.workingHours || "");
    }
  }

  return next;
}

function validateCompletenessForSubmission(hospital) {
  const missing = [];
  if (!(hospital.hospitalName || hospital.name)?.trim()) missing.push("Hospital Full Name");
  if (!hospital.hospitalType) missing.push("Hospital Type");
  if (!hospital.ownership) missing.push("Hospital Ownership");
  if (!hospital.registrationNumber?.trim()) missing.push("Hospital Registration Number");

  const address = hospital.address || {};
  if (!address.line1?.trim()) missing.push("Address");
  if (!address.city?.trim()) missing.push("City");
  if (!(address.state || address.region)?.trim()) missing.push("State");
  if (!(address.pinCode || address.postalCode)?.trim()) missing.push("PIN Code");
  if (!address.country?.trim()) missing.push("Country");

  const contact = hospital.contact || {};
  if (!(contact.officialPhone || hospital.phone)?.trim()) missing.push("Official Hospital Phone Number");
  if (!(contact.officialEmail || hospital.email)?.trim()) missing.push("Official Email Address");

  if (missing.length) {
    throw new AppError(400, `Complete required fields before submitting for verification: ${missing.join(", ")}.`);
  }
}

async function assertUniqueRegistrationNumber(registrationNumber, excludedHospitalId = null) {
  if (!registrationNumber) return;
  const normalized = registrationNumber.trim().toUpperCase();
  const filter = {
    registrationNumber: normalized,
    ...(excludedHospitalId ? { _id: { $ne: excludedHospitalId } } : {}),
  };
  if (await Hospital.exists(filter)) {
    throw new AppError(409, "That hospital registration number is already registered.");
  }
}

function sanitizeDocumentRecord(doc) {
  return {
    _id: doc._id,
    docType: doc.docType,
    docTypeLabel: HOSPITAL_DOCUMENT_LABELS[doc.docType] || doc.docType,
    title: doc.title,
    originalName: doc.originalName,
    mimeType: doc.mimeType,
    bytes: doc.bytes,
    uploadedBy: doc.uploadedBy,
    uploadedAt: doc.uploadedAt,
  };
}

function serializeHospital(hospital, { includeDocuments = true } = {}) {
  const value = plainObject(hospital);
  const documents = Array.isArray(value.documents) ? value.documents.map(sanitizeDocumentRecord) : [];
  if (!includeDocuments) {
    delete value.documents;
  } else {
    value.documents = documents;
  }
  value.hospitalName = value.hospitalName || value.name;
  value.logo = value.logo || value.image || "";
  value.verificationStatus = value.verificationStatus || (value.isActive === false ? "suspended" : "approved");
  return value;
}

export async function listRegisteredHospitals(request, response) {
  const query = request.validatedQuery || {};
  const filter = { ...managedHospitalFilter(request.user) };
  if (query.search) {
    const expression = new RegExp(escapeRegex(query.search), "i");
    filter.$or = [
      { name: expression },
      { hospitalName: expression },
      { shortName: expression },
      { registrationNumber: expression },
      { "address.city": expression },
      { "address.district": expression },
      { "address.state": expression },
      { "address.region": expression },
      { email: expression },
      { "contact.officialEmail": expression },
      { phone: expression },
      { "contact.officialPhone": expression },
    ];
  }
  if (query.ownership && query.ownership !== "all") filter.ownership = query.ownership;
  if (query.hospitalType && query.hospitalType !== "all") filter.hospitalType = query.hospitalType;
  if (query.status && query.status !== "all") filter.isActive = query.status === "active";
  if (query.verification && query.verification !== "all") {
    filter.contactDetailsVerified = query.verification === "verified";
  }
  if (query.verificationStatus && query.verificationStatus !== "all") {
    filter.verificationStatus = query.verificationStatus;
  }

  const sortBy = query.sortBy || "name";
  const sortOrder = query.sortOrder === "desc" ? -1 : 1;
  const sort = { [sortBy]: sortOrder, _id: 1 };
  const includeDocuments = isPlatformAdminRole(request.user.role);

  if (!query.page && !query.pageSize) {
    const hospitals = await Hospital.find(filter).sort(sort);
    return response.json({
      hospitals: hospitals.map((hospital) => serializeHospital(hospital, { includeDocuments })),
    });
  }

  const page = query.page || 1;
  const pageSize = query.pageSize || 12;
  const [hospitals, total] = await Promise.all([
    Hospital.find(filter).sort(sort).skip((page - 1) * pageSize).limit(pageSize).lean(),
    Hospital.countDocuments(filter),
  ]);
  return response.json({
    hospitals: hospitals.map((hospital) => serializeHospital(hospital, { includeDocuments })),
    page,
    pageSize,
    total,
    totalPages: Math.ceil(total / pageSize),
  });
}

export async function getHospitalDetails(request, response) {
  const id = parseId(request.params.id);
  const hospital = await Hospital.findOne({ ...managedHospitalFilter(request.user), _id: id });
  if (!hospital) throw new AppError(404, "Hospital was not found.");

  const includeDocuments = isPlatformAdminRole(request.user.role);
  const [departments, doctors, rooms, bedAggregation, hospitalAdmins, activityLogs] = await Promise.all([
    Department.find({ hospital: id }).sort({ name: 1 }).lean(),
    Doctor.find({ hospital: id }).select("name speciality degree experience fees rating approvalStatus isActive department").populate("department", "name").sort({ name: 1 }).lean(),
    Room.find({ hospital: id }).sort({ roomNumber: 1 }).lean(),
    Bed.aggregate([
      { $match: { hospital: hospital._id } },
      { $group: { _id: { status: "$status", bedType: "$bedType" }, count: { $sum: 1 } } },
    ]),
    User.find({ hospital: id, role: "hospital_admin" })
      .select("name email phone isActive accountStatus invitedAt activatedAt createdAt")
      .sort({ createdAt: -1 })
      .lean(),
    AuditLog.find({
      $or: [
        { resourceType: "Hospital", resourceId: id },
        { "metadata.hospitalId": id.toString() },
      ],
    })
      .populate("actor", "name email role")
      .sort({ createdAt: -1 })
      .limit(100)
      .lean(),
  ]);

  const byStatus = {};
  const byBedType = {};
  let liveTotalBeds = 0;
  for (const row of bedAggregation) {
    const statusKey = row._id.status;
    const typeKey = row._id.bedType;
    byStatus[statusKey] = (byStatus[statusKey] || 0) + row.count;
    byBedType[typeKey] = byBedType[typeKey] || { total: 0, available: 0, occupied: 0, reserved: 0 };
    byBedType[typeKey].total += row.count;
    if (statusKey === "available" || statusKey === "occupied" || statusKey === "reserved") {
      byBedType[typeKey][statusKey] += row.count;
    }
    liveTotalBeds += row.count;
  }

  const inventory = hospital.bedInventory;
  const bedSummary = {
    source: liveTotalBeds > 0 ? "bed_management" : (inventory ? "hospital_inventory" : "unconfigured"),
    totalBeds: liveTotalBeds > 0 ? liveTotalBeds : (inventory?.totalBeds ?? 0),
    availableBeds: liveTotalBeds > 0
      ? (byStatus.available || 0)
      : (inventory ? Math.max(0, inventory.totalBeds - inventory.occupiedBeds) : 0),
    occupiedBeds: liveTotalBeds > 0 ? (byStatus.occupied || 0) : (inventory?.occupiedBeds ?? 0),
    reservedBeds: byStatus.reserved || 0,
    cleaningBeds: byStatus.cleaning || 0,
    maintenanceBeds: byStatus.maintenance || 0,
    blockedBeds: byStatus.blocked || 0,
    byStatus,
    byBedType,
    roomsCount: rooms.length,
    activeRoomsCount: rooms.filter((room) => room.status === "active").length,
    updatedAt: inventory?.updatedAt || null,
  };

  return response.json({
    hospital: serializeHospital(hospital, { includeDocuments }),
    departments,
    doctors,
    rooms,
    bedSummary,
    hospitalAdmins: hospitalAdmins.map((admin) => ({
      _id: admin._id,
      name: admin.name,
      email: admin.email,
      phone: admin.phone || "",
      isActive: Boolean(admin.isActive),
      accountStatus: admin.accountStatus || (admin.isActive ? "active" : "pending_activation"),
      invitedAt: admin.invitedAt,
      activatedAt: admin.activatedAt,
      createdAt: admin.createdAt,
    })),
    activityHistory: activityLogs.map((entry) => ({
      id: entry._id,
      action: entry.action,
      resourceType: entry.resourceType,
      actor: entry.actor ? { name: entry.actor.name, email: entry.actor.email, role: entry.actor.role } : null,
      metadata: entry.metadata || {},
      createdAt: entry.createdAt,
    })),
  });
}

export async function createRegisteredHospital(request, response) {
  const { contactDetailsVerified, verificationStatus, ...rawDetails } = request.body;
  const payload = sanitizeHospitalPayload(rawDetails);
  if (payload.registrationNumber) {
    await assertUniqueRegistrationNumber(payload.registrationNumber);
  }

  const targetStatus = verificationStatus === "pending_verification" ? "pending_verification" : "draft";
  if (targetStatus === "pending_verification") {
    validateCompletenessForSubmission(payload);
  }

  const hasPublicContact = Boolean(
    payload.phone
    || payload.emergencyPhone
    || payload.email
    || payload.address?.line1
    || payload.address?.city,
  );
  if (contactDetailsVerified && !hasPublicContact) {
    throw new AppError(400, "Add a real phone, email, or address before publishing hospital contact details.");
  }

  const hospital = await Hospital.create({
    ...payload,
    verificationStatus: targetStatus,
    isActive: false,
    contactDetailsVerified: Boolean(contactDetailsVerified),
    createdBy: request.user._id,
    ...(targetStatus === "pending_verification"
      ? { submittedAt: new Date(), submittedBy: request.user._id }
      : {}),
  });

  await writeAudit(request, "hospital.created", "Hospital", hospital._id, {
    verificationStatus: targetStatus,
    hospitalName: hospital.name,
  });

  return response.status(201).json({
    hospital: serializeHospital(hospital, { includeDocuments: isPlatformAdminRole(request.user.role) }),
  });
}

export async function updateRegisteredHospital(request, response) {
  const id = parseId(request.params.id);
  const existing = await Hospital.findOne({ ...managedHospitalFilter(request.user), _id: id });
  if (!existing) throw new AppError(404, "Hospital was not found.");

  if (request.user.role === "hospital_admin") {
    const restrictedKeys = [
      "isActive",
      "contactDetailsVerified",
      "verificationStatus",
      "registrationNumber",
    ];
    if (restrictedKeys.some((key) => Object.hasOwn(request.body, key))) {
      throw new AppError(403, "Only a platform administrator can change hospital activation, registration number, or verification status.");
    }
  }

  const { verificationStatus: requestedStatus, ...rawUpdates } = request.body;
  const updates = sanitizeHospitalPayload(rawUpdates, existing);

  if (updates.registrationNumber) {
    await assertUniqueRegistrationNumber(updates.registrationNumber, id);
  }

  if (requestedStatus && requestedStatus !== existing.verificationStatus) {
    if (!["draft", "rejected"].includes(existing.verificationStatus || "draft") && requestedStatus === "pending_verification") {
      throw new AppError(409, "Only draft or rejected hospital registrations can be submitted for verification.");
    }
    if (requestedStatus === "pending_verification") {
      validateCompletenessForSubmission({ ...plainObject(existing), ...updates });
      updates.verificationStatus = "pending_verification";
      updates.submittedAt = new Date();
      updates.submittedBy = request.user._id;
      updates.isActive = false;
    } else if (requestedStatus === "draft") {
      updates.verificationStatus = "draft";
      updates.isActive = false;
    }
  }

  if (request.body.contactDetailsVerified === true) {
    const currentAddress = plainObject(existing.address);
    const address = { ...currentAddress, ...(updates.address || {}) };
    const hasPublicContact = Boolean(updates.phone ?? existing.phone)
      || Boolean(updates.emergencyPhone ?? existing.emergencyPhone)
      || Boolean(updates.email ?? existing.email)
      || Boolean(address.line1 || address.city);
    if (!hasPublicContact) {
      throw new AppError(400, "Add a real phone, email, or address before publishing hospital contact details.");
    }
  }

  const hospital = await Hospital.findByIdAndUpdate(
    existing._id,
    { $set: updates },
    { new: true, runValidators: true },
  );

  await writeAudit(request, "hospital.updated", "Hospital", id, {
    fields: Object.keys(request.body),
  });

  return response.json({
    hospital: serializeHospital(hospital, { includeDocuments: isPlatformAdminRole(request.user.role) }),
  });
}

export async function uploadHospitalLogo(request, response) {
  const id = parseId(request.params.id);
  const hospital = await Hospital.findOne({ ...managedHospitalFilter(request.user), _id: id });
  if (!hospital) throw new AppError(404, "Hospital was not found.");

  const url = await storeHospitalMediaImage(request.file, id.toString(), "logo");
  hospital.logo = url;
  hospital.image = url;
  await hospital.save();

  await writeAudit(request, "hospital.logo_updated", "Hospital", hospital._id);
  return response.json({ hospital: serializeHospital(hospital) });
}

export async function uploadHospitalCoverImage(request, response) {
  const id = parseId(request.params.id);
  const hospital = await Hospital.findOne({ ...managedHospitalFilter(request.user), _id: id });
  if (!hospital) throw new AppError(404, "Hospital was not found.");

  const url = await storeHospitalMediaImage(request.file, id.toString(), "cover");
  hospital.coverImage = url;
  await hospital.save();

  await writeAudit(request, "hospital.cover_updated", "Hospital", hospital._id);
  return response.json({ hospital: serializeHospital(hospital) });
}

export async function serveHospitalMedia(request, response) {
  const { buffer, mimeType } = await readHospitalMediaFile(request.params.filename);
  response.set("Content-Type", mimeType);
  response.set("X-Content-Type-Options", "nosniff");
  response.set("Cache-Control", "public, max-age=86400");
  return response.send(buffer);
}

export async function uploadHospitalDocument(request, response) {
  const id = parseId(request.params.id);
  const hospital = await Hospital.findById(id);
  if (!hospital) throw new AppError(404, "Hospital was not found.");

  const parsed = hospitalDocumentUploadSchema.safeParse(request.body);
  if (!parsed.success) {
    throw new AppError(400, parsed.error.issues.map((issue) => issue.message).join(", "));
  }

  const stored = await storeHospitalDocument(request.file, hospital._id);
  const documentEntry = {
    docType: parsed.data.docType,
    title: sanitizeDocumentTitle(parsed.data.title, HOSPITAL_DOCUMENT_LABELS[parsed.data.docType] || stored.originalName),
    originalName: stored.originalName,
    mimeType: stored.mimeType,
    bytes: stored.bytes,
    storageKey: stored.storageKey,
    uploadedBy: request.user._id,
    uploadedAt: new Date(),
  };

  hospital.documents.push(documentEntry);
  try {
    await hospital.save();
  } catch (error) {
    await deleteHospitalDocumentFile(stored.storageKey).catch(() => {});
    throw error;
  }

  const savedDoc = hospital.documents[hospital.documents.length - 1];
  await writeAudit(request, "hospital.document_uploaded", "Hospital", hospital._id, {
    docId: savedDoc._id.toString(),
    docType: savedDoc.docType,
    title: savedDoc.title,
  });

  return response.status(201).json({
    document: sanitizeDocumentRecord(savedDoc),
    hospital: serializeHospital(hospital),
  });
}

export async function downloadHospitalDocument(request, response) {
  const id = parseId(request.params.id);
  const docId = parseId(request.params.docId);

  const hospital = await Hospital.findById(id).select("+documents.storageKey");
  if (!hospital) throw new AppError(404, "Hospital was not found.");

  const doc = hospital.documents?.id(docId);
  if (!doc) throw new AppError(404, "Hospital document was not found.");

  const buffer = await readHospitalDocumentBuffer(doc.storageKey);
  const disposition = request.query.download === "1" ? "attachment" : "inline";
  const safeName = sanitizeDocumentTitle(doc.originalName, "hospital-document").replace(/"/g, "");

  await writeAudit(request, "hospital.document_accessed", "Hospital", hospital._id, {
    docId: doc._id.toString(),
    docType: doc.docType,
    mode: disposition,
  });

  response.set("Content-Type", doc.mimeType);
  response.set("Content-Disposition", `${disposition}; filename="${safeName}"`);
  response.set("Cache-Control", "private, no-store");
  response.set("X-Content-Type-Options", "nosniff");
  return response.send(buffer);
}

export async function deleteHospitalDocument(request, response) {
  const id = parseId(request.params.id);
  const docId = parseId(request.params.docId);

  const hospital = await Hospital.findById(id).select("+documents.storageKey");
  if (!hospital) throw new AppError(404, "Hospital was not found.");

  const doc = hospital.documents?.id(docId);
  if (!doc) throw new AppError(404, "Hospital document was not found.");

  const storageKey = doc.storageKey;
  const docType = doc.docType;
  const title = doc.title;

  hospital.documents.pull({ _id: doc._id });
  await hospital.save();
  await deleteHospitalDocumentFile(storageKey).catch(() => {});

  await writeAudit(request, "hospital.document_deleted", "Hospital", hospital._id, {
    docId: docId.toString(),
    docType,
    title,
  });

  return response.json({ hospital: serializeHospital(hospital) });
}

export async function submitHospitalForVerification(request, response) {
  const id = parseId(request.params.id);
  const hospital = await Hospital.findById(id);
  if (!hospital) throw new AppError(404, "Hospital was not found.");

  if (!["draft", "rejected"].includes(hospital.verificationStatus || "draft")) {
    throw new AppError(409, "Only draft or rejected hospital registrations can be submitted for verification.");
  }

  validateCompletenessForSubmission(hospital);
  if (!hospital.documents?.length) {
    throw new AppError(400, "Upload at least one supporting registration document before submitting for verification.");
  }

  hospital.verificationStatus = "pending_verification";
  hospital.submittedAt = new Date();
  hospital.submittedBy = request.user._id;
  hospital.rejectionReason = undefined;
  hospital.isActive = false;
  await hospital.save();

  await writeAudit(request, "hospital.submitted_for_verification", "Hospital", hospital._id, {
    documentCount: hospital.documents.length,
  });

  return response.json({ hospital: serializeHospital(hospital) });
}

export async function approveHospital(request, response) {
  const id = parseId(request.params.id);
  const hospital = await Hospital.findById(id);
  if (!hospital) throw new AppError(404, "Hospital was not found.");

  if (hospital.verificationStatus === "approved") {
    throw new AppError(409, "This hospital is already approved.");
  }
  if (hospital.verificationStatus === "suspended") {
    throw new AppError(409, "Use the Activate action to restore a suspended hospital.");
  }

  validateCompletenessForSubmission(hospital);

  hospital.verificationStatus = "approved";
  hospital.approvedAt = new Date();
  hospital.approvedBy = request.user._id;
  hospital.rejectionReason = undefined;
  hospital.suspensionReason = undefined;
  hospital.contactDetailsVerified = true;
  hospital.isActive = true;
  await hospital.save();

  await writeAudit(request, "hospital.approved", "Hospital", hospital._id, {
    hospitalName: hospital.name,
  });

  return response.json({ hospital: serializeHospital(hospital) });
}

export async function rejectHospital(request, response) {
  const id = parseId(request.params.id);
  const reason = request.body.reason?.trim();
  if (!reason || reason.length < 3) {
    throw new AppError(400, "Provide a clear rejection reason of at least 3 characters.");
  }

  const hospital = await Hospital.findById(id);
  if (!hospital) throw new AppError(404, "Hospital was not found.");

  hospital.verificationStatus = "rejected";
  hospital.rejectedAt = new Date();
  hospital.rejectedBy = request.user._id;
  hospital.rejectionReason = reason;
  hospital.isActive = false;
  await hospital.save();

  await writeAudit(request, "hospital.rejected", "Hospital", hospital._id, { reason });

  return response.json({ hospital: serializeHospital(hospital) });
}

export async function suspendHospital(request, response) {
  const id = parseId(request.params.id);
  const reason = request.body.reason?.trim();
  if (!reason || reason.length < 3) {
    throw new AppError(400, "Provide a suspension reason of at least 3 characters.");
  }

  const hospital = await Hospital.findById(id);
  if (!hospital) throw new AppError(404, "Hospital was not found.");
  if (hospital.verificationStatus === "suspended") {
    throw new AppError(409, "This hospital is already suspended.");
  }

  hospital.verificationStatus = "suspended";
  hospital.suspendedAt = new Date();
  hospital.suspendedBy = request.user._id;
  hospital.suspensionReason = reason;
  hospital.isActive = false;
  await hospital.save();

  await writeAudit(request, "hospital.suspended", "Hospital", hospital._id, { reason });

  return response.json({ hospital: serializeHospital(hospital) });
}

export async function activateHospital(request, response) {
  const id = parseId(request.params.id);
  const hospital = await Hospital.findById(id);
  if (!hospital) throw new AppError(404, "Hospital was not found.");

  if (!["approved", "suspended"].includes(hospital.verificationStatus)) {
    throw new AppError(409, "Approve the hospital registration before activating it on MediBook.");
  }

  hospital.verificationStatus = "approved";
  hospital.isActive = true;
  hospital.suspensionReason = undefined;
  hospital.suspendedAt = null;
  await hospital.save();

  await writeAudit(request, "hospital.activated", "Hospital", hospital._id, {
    hospitalName: hospital.name,
  });

  return response.json({ hospital: serializeHospital(hospital) });
}

export async function inviteHospitalAdmin(request, response) {
  const id = parseId(request.params.id);
  const hospital = await Hospital.findById(id).select("_id name verificationStatus isActive");
  if (!hospital) throw new AppError(404, "Hospital was not found.");

  if (hospital.verificationStatus !== "approved") {
    throw new AppError(409, "Hospital must be approved before inviting a Hospital Admin.");
  }

  if (await User.exists({ email: request.body.email })) {
    throw new AppError(409, "An account with this email already exists.");
  }

  const rawToken = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(rawToken).digest("hex");
  const invitationExpiresAt = new Date(Date.now() + 72 * 60 * 60 * 1000);
  const placeholderPassword = await bcrypt.hash(randomBytes(32).toString("hex"), 12);

  const adminUser = await User.create({
    name: request.body.name,
    email: request.body.email,
    ...(request.body.phone ? { phone: request.body.phone } : {}),
    role: "hospital_admin",
    hospital: hospital._id,
    isActive: false,
    accountStatus: "pending_activation",
    passwordHash: placeholderPassword,
    invitationTokenHash: tokenHash,
    invitationExpiresAt,
    invitedBy: request.user._id,
    invitedAt: new Date(),
  });

  await writeAudit(request, "hospital_admin.invited", "Hospital", hospital._id, {
    hospitalId: hospital._id.toString(),
    invitedUserId: adminUser._id.toString(),
    invitedEmail: adminUser.email,
  });

  return response.status(201).json({
    admin: {
      _id: adminUser._id,
      name: adminUser.name,
      email: adminUser.email,
      phone: adminUser.phone || "",
      role: adminUser.role,
      hospital: { _id: hospital._id, name: hospital.name },
      isActive: false,
      accountStatus: "pending_activation",
      invitedAt: adminUser.invitedAt,
      invitationExpiresAt,
    },
    activationToken: rawToken,
    activationPath: `/activate-hospital-admin?token=${rawToken}`,
  });
}

export async function resendHospitalAdminInvite(request, response) {
  const id = parseId(request.params.id);
  const userId = parseId(request.params.userId);

  const hospital = await Hospital.findById(id).select("_id name verificationStatus");
  if (!hospital) throw new AppError(404, "Hospital was not found.");
  if (hospital.verificationStatus !== "approved") {
    throw new AppError(409, "Hospital must be approved before sending an admin invitation.");
  }

  const adminUser = await User.findOne({ _id: userId, hospital: id, role: "hospital_admin" })
    .select("+invitationTokenHash +invitationExpiresAt");
  if (!adminUser) throw new AppError(404, "Hospital Admin invitation was not found.");
  if (adminUser.accountStatus === "active" && adminUser.isActive) {
    throw new AppError(409, "This Hospital Admin account is already active.");
  }

  const rawToken = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(rawToken).digest("hex");
  const invitationExpiresAt = new Date(Date.now() + 72 * 60 * 60 * 1000);

  adminUser.invitationTokenHash = tokenHash;
  adminUser.invitationExpiresAt = invitationExpiresAt;
  adminUser.invitedAt = new Date();
  adminUser.invitedBy = request.user._id;
  await adminUser.save();

  await writeAudit(request, "hospital_admin.invite_resent", "Hospital", hospital._id, {
    hospitalId: hospital._id.toString(),
    invitedUserId: adminUser._id.toString(),
    invitedEmail: adminUser.email,
  });

  return response.json({
    admin: {
      _id: adminUser._id,
      name: adminUser.name,
      email: adminUser.email,
      accountStatus: adminUser.accountStatus,
      invitedAt: adminUser.invitedAt,
      invitationExpiresAt,
    },
    activationToken: rawToken,
    activationPath: `/activate-hospital-admin?token=${rawToken}`,
  });
}

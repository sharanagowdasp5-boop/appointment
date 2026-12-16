import bcrypt from "bcryptjs";
import { Appointment, AuditLog, Bed, Department, Doctor, DoctorAvailability, EmergencyRequest, Hospital, MedicalAccessLog, MedicalRecord, NewsletterSubscription, Notification, Nurse, Patient, Payment, Specialization, User } from "../models/index.js";
import { AppError, asyncHandler, authorize, objectId, requireAuth, validate } from "../middleware/index.js";
import { hospitalClock, isPastSlot } from "../helpers/time.js";
import { assignedHospitalId } from "../helpers/role-access.js";
import { deleteDepartmentImage, receiveDepartmentImage, receiveDoctorImage, uploadDepartmentImage, uploadDoctorImage, uploadHospitalGalleryImage, uploadHospitalImage } from "../services/doctor-images.js";
import { buildBedAvailabilitySnapshot } from "../services/bed-availability.js";
import { bedInventoryInputSchema } from "../validators/bed-availability.js";
import { csvCell } from "../helpers/csv.js";
import { publishAppointmentUpdate } from "../services/appointment-events.js";
import { appointmentTransitions, rescheduleHistory, transitionUpdate } from "../services/appointment-workflow.js";
import { cancelUnpaidAppointmentPayments, publishPaymentUpdate } from "../services/payment-events.js";
import { allocateQueueToken, claimQueueForConsultation, findNextCallableAppointment, getQueueSnapshot, publishClinicQueueUpdate, releaseQueueConsultation } from "../services/clinic-queue.js";

const parseId = (value) => {
  const parsed = objectId.safeParse(value);
  if (!parsed.success) throw new AppError(400, "A valid ID is required.");
  return parsed.data;
};
const appointmentStatuses = ["pending", "confirmed", "checked-in", "in-consultation", "completed", "rejected", "cancelled", "no-show"];
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const normalizeDepartmentName = (name) => name.normalize("NFKC").trim().toLowerCase();
const patientPopulate = { path: "user", select: "name email phone isActive createdAt" };
const appointmentPopulate = [
  { path: "doctor", select: "name speciality image fees" },
  { path: "patient", select: "user phone age gender dateOfBirth address", populate: patientPopulate },
  { path: "hospital", select: "name" },
];
async function writeAuditLog(request, action, resourceType, resourceId, metadata = {}) {
  await AuditLog.create({
    actor: request.user._id,
    action,
    resourceType,
    resourceId,
    metadata,
  });
}
function departmentHospitalFilter(user) {
  if (user.role !== "hospital_admin") return {};
  const hospitalId = user.hospital?.toString();
  if (!hospitalId) throw new AppError(403, "Your administrator account is not assigned to a hospital.");
  return { hospital: hospitalId };
}
function managedHospitalFilter(user) {
  if (user.role !== "hospital_admin") return {};
  const hospitalId = user.hospital?.toString();
  if (!hospitalId) throw new AppError(403, "Your administrator account is not assigned to a hospital.");
  return { _id: hospitalId };
}
function assignedHospitalFilter(user) {
  if (user.role !== "hospital_admin" && user.role !== "nurse") return {};
  const hospitalId = assignedHospitalId(user);
  if (!hospitalId) throw new AppError(403, "Your account is not assigned to a hospital.");
  return { hospital: hospitalId };
}
function assignedHospital(user) {
  if (user.role !== "hospital_admin") return null;
  const hospitalId = assignedHospitalId(user);
  if (!hospitalId) throw new AppError(403, "Your administrator account is not assigned to a hospital.");
  return hospitalId;
}
async function findManagedHospital(request, hospitalId) {
  const hospital = await Hospital.findOne({
    ...managedHospitalFilter(request.user),
    _id: parseId(hospitalId),
  });
  if (!hospital) throw new AppError(404, "Hospital was not found.");
  return hospital;
}
async function findManagedDepartment(request, departmentId) {
  const department = await Department.findOne({
    _id: parseId(departmentId),
    ...departmentHospitalFilter(request.user),
  });
  if (!department) throw new AppError(404, "Department was not found.");
  return department;
}
async function findManagedDoctor(request, doctorId) {
  const doctor = await Doctor.findOne({
    _id: parseId(doctorId),
    ...departmentHospitalFilter(request.user),
  });
  if (!doctor) throw new AppError(404, "Doctor was not found.");
  return doctor;
}
function departmentDto(department, extra = {}) {
  const value = typeof department.toObject === "function" ? department.toObject() : { ...department };
  delete value.normalizedName;
  return {
    ...value,
    departmentName: value.name,
    departmentImage: value.image || "",
    hospitalId: value.hospital?._id || value.hospital,
    status: value.isActive === false ? "inactive" : "active",
    ...extra,
  };
}
async function departmentManagementDtos(departments) {
  if (!departments.length) return [];
  const departmentIds = departments.map((department) => department._id);
  const [assignedDoctors, appointmentCounts] = await Promise.all([
    Doctor.find({ department: { $in: departmentIds } })
      .select("_id name speciality image hospital department isActive approvalStatus")
      .lean(),
    Appointment.aggregate([
      { $match: { department: { $in: departmentIds } } },
      { $group: { _id: "$department", count: { $sum: 1 } } },
    ]),
  ]);
  const doctorsByDepartment = new Map();
  for (const doctor of assignedDoctors) {
    const key = doctor.department.toString();
    doctorsByDepartment.set(key, [...(doctorsByDepartment.get(key) || []), doctor]);
  }
  const appointmentsByDepartment = new Map(appointmentCounts.map(({ _id, count }) => [_id.toString(), count]));
  return departments.map((department) => {
    const id = department._id.toString();
    const doctors = doctorsByDepartment.get(id) || [];
    return departmentDto(department, {
      assignedDoctors: doctors,
      doctorCount: doctors.length,
      appointmentCount: appointmentsByDepartment.get(id) || 0,
    });
  });
}
async function assertDepartmentNameAvailable(hospitalId, name, excludedId) {
  const filter = {
    hospital: hospitalId,
    name: { $regex: `^${escapeRegex(name)}$`, $options: "i" },
    ...(excludedId ? { _id: { $ne: excludedId } } : {}),
  };
  if (await Department.exists(filter)) {
    throw new AppError(409, "A department with this name already exists at the selected hospital.");
  }
}
async function assertDepartmentCodeAvailable(hospitalId, departmentCode, excludedId) {
  if (!departmentCode) return;
  const filter = {
    hospital: hospitalId,
    departmentCode: departmentCode.trim().toUpperCase(),
    ...(excludedId ? { _id: { $ne: excludedId } } : {}),
  };
  if (await Department.exists(filter)) {
    throw new AppError(409, "A department with this code already exists at the selected hospital.");
  }
}
async function assertDepartmentDoctorsBelongToHospital(hospitalId, doctorIds) {
  const uniqueIds = [...new Set(doctorIds || [])];
  if (uniqueIds.length) {
    const eligibleDoctors = await Doctor.find({
      _id: { $in: uniqueIds },
      hospital: hospitalId,
    }).select("_id");
    if (eligibleDoctors.length !== uniqueIds.length) {
      throw new AppError(400, "Assign only doctors who belong to this department’s hospital.");
    }
  }
  return uniqueIds;
}
async function assignDepartmentDoctors(department, doctorIds) {
  const uniqueIds = [...new Set((doctorIds || []).map((id) => id.toString()))];
  const removedAssignments = {
    department: department._id,
    ...(uniqueIds.length ? { _id: { $nin: uniqueIds } } : {}),
  };
  await Doctor.updateMany(removedAssignments, { $unset: { department: 1 } });
  if (uniqueIds.length) {
    await Doctor.updateMany(
      { _id: { $in: uniqueIds }, hospital: department.hospital },
      { $set: { department: department._id } },
    );
  }
}
function departmentWriteConflict(error) {
  if (error?.code !== 11000) return error;
  if (error.keyPattern?.departmentCode) {
    return new AppError(409, "A department with this code already exists at the selected hospital.");
  }
  return new AppError(409, "A department with this name already exists at the selected hospital.");
}
async function buildAdminAppointmentFilter(query, user) {
  const filter = assignedHospitalFilter(user);
  if (query.status && !appointmentStatuses.includes(query.status)) throw new AppError(400, "Choose a valid appointment status.");
  if (query.status) filter.status = query.status;
  if (query.from || query.to) {
    const dateFilter = {};
    if (query.from) {
      const from = new Date(`${query.from}T00:00:00.000Z`);
      if (Number.isNaN(from.valueOf()) || from.toISOString().slice(0, 10) !== query.from) throw new AppError(400, "Enter a valid start date.");
      dateFilter.$gte = from;
    }
    if (query.to) {
      const to = new Date(`${query.to}T00:00:00.000Z`);
      if (Number.isNaN(to.valueOf()) || to.toISOString().slice(0, 10) !== query.to) throw new AppError(400, "Enter a valid end date.");
      to.setUTCDate(to.getUTCDate() + 1);
      dateFilter.$lt = to;
    }
    if (dateFilter.$gte && dateFilter.$lt && dateFilter.$gte >= dateFilter.$lt) throw new AppError(400, "The end date must be on or after the start date.");
    filter.date = dateFilter;
  }
  const search = String(query.search || "").trim().slice(0, 100);
  if (search) {
    const expression = new RegExp(escapeRegex(search), "i");
    const [users, patients, doctors, hospitals] = await Promise.all([
      User.find({ role: "patient", $or: [{ name: expression }, { email: expression }, { phone: expression }] }).select("_id"),
      Patient.find({ phone: expression }).select("_id"),
      Doctor.find({ name: expression }).select("_id"),
      Hospital.find({ name: expression }).select("_id"),
    ]);
    filter.$or = [
      ...( /^[a-f\d]{24}$/i.test(search) ? [{ _id: search }] : []),
      { patient: { $in: [...users.map((item) => item._id), ...patients.map((item) => item._id)] } },
      { doctor: { $in: doctors.map((item) => item._id) } },
      { hospital: { $in: hospitals.map((item) => item._id) } },
    ];
  }
  return filter;
}
async function notifyAppointment(appointment, title, message, request, action, previousDate) {
  await publishAppointmentUpdate(appointment, {
    io: request.app.locals.io,
    title,
    message,
    action,
    previousDate,
  });
}
async function releaseAppointmentSlot(appointment) {
  await DoctorAvailability.updateOne(
    { doctor: appointment.doctor, date: appointment.date, slots: { $elemMatch: { startAt: appointment.slot, appointment: appointment._id } } },
    { $set: { "slots.$.isBooked": false, "slots.$.appointment": null } },
  );
}

export async function managementHandler1(_request, response) {
  const departments = await Department.find({ isActive: true }).sort({ name: 1 }).populate("hospital", "name");
  return response.json({ departments: departments.map((department) => departmentDto(department)) });
}

export async function managementHandler38(request, response) {
  const departments = await Department.find(departmentHospitalFilter(request.user)).sort({ name: 1 }).populate("hospital", "name");
  return response.json({ departments: await departmentManagementDtos(departments) });
}

export async function managementHandler2(_request, response) {
  return response.json({
  specializations: await Specialization.find({ isActive: true }).sort({ name: 1 }),
});
}

export async function managementHandler3(request, response) {
  const dateValue = request.query.date === undefined
    ? hospitalClock("Asia/Kolkata").date
    : String(request.query.date);
  const date = new Date(`${dateValue}T00:00:00.000Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateValue) || Number.isNaN(date.valueOf()) || date.toISOString().slice(0, 10) !== dateValue) {
    throw new AppError(400, "Enter a valid queue date.");
  }
  const appointmentFilter = {
    date,
    status: { $in: ["confirmed", "checked-in", "in-consultation"] },
    ...assignedHospitalFilter(request.user),
  };
  const activeDoctorIds = await Appointment.distinct("doctor", appointmentFilter);
  const doctors = activeDoctorIds.length ? await Doctor.find({
    _id: { $in: activeDoctorIds },
    isActive: true,
    approvalStatus: { $ne: "rejected" },
  })
    .select("name speciality hospital averageConsultationMinutes")
    .populate("hospital", "name") : [];
  const queues = await Promise.all(doctors.map(async (doctor) => ({
    doctor: {
      id: doctor._id,
      name: doctor.name,
      speciality: doctor.speciality,
      hospital: doctor.hospital?.name || "Hospital",
    },
    queue: await getQueueSnapshot(doctor._id, date, doctor.averageConsultationMinutes || 15),
  })));
  return response.json({
    date: dateValue,
    queues: queues
      .filter(({ queue }) => queue.scheduledCount > 0)
      .map(({ doctor, queue }) => ({
        doctor,
        queue: {
          ...queue,
          appointments: queue.appointments.map(({ patientUserId, ...appointment }) => appointment),
        },
      })),
  });
}

export async function managementHandler4(request, response) {
  const page = Math.max(Number(request.query.page) || 1, 1);
  const pageSize = Math.min(Math.max(Number(request.query.pageSize) || 25, 1), 100);
  const filter = {};
  const hospitalId = assignedHospital(request.user);
  if (hospitalId) {
    filter.appointment = { $in: await Appointment.distinct("_id", { hospital: hospitalId }) };
  }
  if (request.query.status) {
    if (!["created", "processing", "pending", "paid", "failed", "refund-pending", "refunded", "cancelled"].includes(request.query.status)) {
      throw new AppError(400, "Choose a valid payment status.");
    }
    filter.status = request.query.status;
  }
  if (request.query.method) {
    if (!["razorpay", "cash-at-hospital"].includes(request.query.method)) throw new AppError(400, "Choose a valid payment method.");
    filter.paymentMethod = request.query.method;
  }
  const [records, total, summary] = await Promise.all([
    Payment.find(filter).sort({ createdAt: -1 }).skip((page - 1) * pageSize).limit(pageSize)
      .populate({ path: "patient", select: "user", populate: { path: "user", select: "name email" } })
      .populate({ path: "appointment", select: "date slot status doctor", populate: { path: "doctor", select: "name speciality" } }),
    Payment.countDocuments(filter),
    Payment.aggregate([
      { $match: filter },
      { $group: {
        _id: null,
        paidOnline: { $sum: { $cond: [{ $and: [{ $eq: ["$status", "paid"] }, { $eq: ["$paymentMethod", "razorpay"] }] }, "$amount", 0] } },
        cashCollected: { $sum: { $cond: [{ $and: [{ $eq: ["$status", "paid"] }, { $eq: ["$paymentMethod", "cash-at-hospital"] }] }, "$amount", 0] } },
        pendingCash: { $sum: { $cond: [{ $and: [{ $eq: ["$status", "pending"] }, { $eq: ["$paymentMethod", "cash-at-hospital"] }] }, 1, 0] } },
        failed: { $sum: { $cond: [{ $eq: ["$status", "failed"] }, 1, 0] } },
        refundPending: { $sum: { $cond: [{ $eq: ["$status", "refund-pending"] }, 1, 0] } },
      } },
    ]),
  ]);
  return response.json({
    payments: records.map((payment) => ({
      id: payment._id,
      amount: payment.amount,
      currency: payment.currency,
      paymentMethod: payment.paymentMethod,
      status: payment.status,
      createdAt: payment.createdAt,
      receiptNumber: payment.receiptNumber,
      patient: { name: payment.patient?.user?.name || "Patient", email: payment.patient?.user?.email || "" },
      appointment: payment.appointment ? {
        id: payment.appointment._id,
        date: payment.appointment.date,
        slot: payment.appointment.slot,
        status: payment.appointment.status,
        doctor: payment.appointment.doctor?.name || "Doctor",
        speciality: payment.appointment.doctor?.speciality || "",
      } : null,
    })),
    summary: summary[0] || { paidOnline: 0, cashCollected: 0, pendingCash: 0, failed: 0, refundPending: 0 },
    page,
    pageSize,
    total,
    totalPages: Math.ceil(total / pageSize),
  });
}

export async function managementHandler5(request, response) {
  const id = parseId(request.params.id);
  const payment = await Payment.findOne({ _id: id, paymentMethod: "cash-at-hospital", status: "pending" });
  if (!payment) throw new AppError(404, "A pending Cash at Hospital payment was not found.");
  const appointment = await Appointment.findById(payment.appointment).select("status hospital");
  if (!appointment || !["confirmed", "checked-in", "in-consultation", "completed"].includes(appointment.status)) {
    throw new AppError(409, "Cash can be collected only after the appointment has been confirmed.");
  }
  if (["receptionist", "hospital_admin"].includes(request.user.role)) {
    const hospitalId = assignedHospitalId(request.user);
    if (!hospitalId) throw new AppError(403, "Ask an administrator to assign your account to a hospital.");
    if (appointment.hospital?.toString() !== hospitalId) {
      throw new AppError(404, "A pending Cash at Hospital payment was not found.");
    }
  }
  const now = new Date();
  const receiptNumber = `MB-${now.getTime()}-${payment._id.toString().slice(-6).toUpperCase()}`;
  const collected = await Payment.findOneAndUpdate(
    { _id: id, paymentMethod: "cash-at-hospital", status: "pending" },
    {
      $set: { status: "paid", collectedBy: request.user._id, collectedAt: now, verifiedAt: now, receiptNumber },
      $unset: { activePaymentKey: 1 },
      $push: { statusHistory: { status: "paid", changedBy: request.user._id, reason: "Cash collected at hospital reception." } },
    },
    { new: true, runValidators: true },
  );
  if (!collected) throw new AppError(409, "This cash payment was already collected or changed.");
  const updatedAppointment = await Appointment.findByIdAndUpdate(
    collected.appointment,
    { $set: { paymentStatus: "paid" } },
    { new: true },
  );
  if (!updatedAppointment) {
    await Payment.findOneAndUpdate(
      { _id: id, status: "paid", collectedBy: request.user._id },
      {
        $set: { status: "pending", activePaymentKey: collected.appointment.toString() },
        $unset: { collectedBy: 1, collectedAt: 1, verifiedAt: 1, receiptNumber: 1 },
        $push: { statusHistory: { status: "pending", changedBy: request.user._id, reason: "Appointment record was not found; collection update rolled back." } },
      },
    );
    throw new AppError(404, "The appointment was not found; cash collection was not recorded.");
  }
  await writeAuditLog(request, "payment.cash_collected", "Payment", id, { amount: collected.amount, receiptNumber });
  const patient = await Patient.findById(collected.patient).select("user");
  if (patient?.user) {
    await publishPaymentUpdate({
      io: request.app.locals.io,
      userId: patient.user,
      payment: collected,
      title: "Cash payment received",
      message: `Your Cash at Hospital payment of ${collected.currency} ${collected.amount} has been recorded.`,
    });
  }
  return response.json({ payment: { id: collected._id, status: collected.status, receiptNumber: collected.receiptNumber } });
}

export async function managementHandler6(_request, response) {
  const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const [storageRows, uploadFailuresLast7Days, accessLogs] = await Promise.all([
    MedicalRecord.aggregate([{
      $group: {
        _id: null,
        totalRecords: { $sum: 1 },
        privateFiles: { $sum: { $cond: [{ $ifNull: ["$file", false] }, 1, 0] } },
        storedBytes: { $sum: { $ifNull: ["$file.bytes", 0] } },
      },
    }]),
    MedicalAccessLog.countDocuments({ action: "upload-failed", createdAt: { $gte: since } }),
    MedicalAccessLog.find()
      .select("actor actorRole patient record action resultCount reasonCode createdAt")
      .sort({ createdAt: -1 })
      .limit(30)
      .populate("actor", "name role"),
  ]);
  const storage = storageRows[0] || { totalRecords: 0, privateFiles: 0, storedBytes: 0 };
  return response.json({
    storage: {
      totalRecords: storage.totalRecords,
      privateFiles: storage.privateFiles,
      storedBytes: storage.storedBytes,
    },
    uploadFailuresLast7Days,
    retentionPolicy: {
      mode: "manual",
      automaticDeletion: false,
      description: "Files are not automatically deleted. Patients can delete files they uploaded.",
    },
    accessLogs: accessLogs.map((entry) => ({
      id: entry._id,
      actorName: entry.actor?.name || "Account",
      actorRole: entry.actorRole,
      patientId: entry.patient ? String(entry.patient) : null,
      recordId: entry.record ? String(entry.record) : null,
      action: entry.action,
      resultCount: entry.resultCount,
      reasonCode: entry.reasonCode,
      createdAt: entry.createdAt,
    })),
  });
}

export async function managementHandler7(request, response) {
  const query = request.validatedQuery || {};
  const filter = { ...managedHospitalFilter(request.user) };
  if (query.search) {
    const expression = new RegExp(escapeRegex(query.search), "i");
    filter.$or = [
      { name: expression },
      { "address.city": expression },
      { "address.region": expression },
      { email: expression },
      { phone: expression },
    ];
  }
  if (query.ownership && query.ownership !== "all") filter.ownership = query.ownership;
  if (query.status && query.status !== "all") filter.isActive = query.status === "active";
  if (query.verification && query.verification !== "all") {
    filter.contactDetailsVerified = query.verification === "verified";
  }
  const sortBy = query.sortBy || "name";
  const sortOrder = query.sortOrder === "desc" ? -1 : 1;
  const sort = { [sortBy]: sortOrder, _id: 1 };
  if (!query.page && !query.pageSize) {
    return response.json({ hospitals: await Hospital.find(filter).sort(sort) });
  }

  const page = query.page || 1;
  const pageSize = query.pageSize || 12;
  const [hospitals, total] = await Promise.all([
    Hospital.find(filter).sort(sort).skip((page - 1) * pageSize).limit(pageSize).lean(),
    Hospital.countDocuments(filter),
  ]);
  return response.json({ hospitals, page, pageSize, total, totalPages: Math.ceil(total / pageSize) });
}

export async function managementHandler8(request, response) {
  const hospitals = await Hospital.find({ isActive: true, ...managedHospitalFilter(request.user) }).select("name bedInventory").sort({ name: 1 }).lean();
  return response.json(buildBedAvailabilitySnapshot(hospitals));
}

export async function managementHandler9(_request, response) {
  return response.json({
  specializations: await Specialization.find().sort({ name: 1 }),
});
}

export async function managementHandler10(request, response) {
  return response.status(201).json({
  specialization: await Specialization.create(request.body),
});
}

export async function managementHandler11(request, response) {
  const specialization = await Specialization.findByIdAndUpdate(parseId(request.params.id), { $set: request.body }, { new: true, runValidators: true });
  if (!specialization) throw new AppError(404, "Specialization was not found.");
  return response.json({ specialization });
}

export async function managementHandler12(request, response) {
  const { contactDetailsVerified, ...details } = request.body;
  const hasPublicContact = Boolean(details.phone || details.email || details.address?.line1 || details.address?.city);
  if (contactDetailsVerified && !hasPublicContact) throw new AppError(400, "Add a real phone, email, or address before publishing hospital contact details.");
  return response.status(201).json({ hospital: await Hospital.create({ ...details, contactDetailsVerified: Boolean(contactDetailsVerified) }) });
}

export async function managementHandler13(request, response) {
  const id = parseId(request.params.id);
  const existing = await findManagedHospital(request, id);
  if (request.user.role === "hospital_admin"
    && (Object.hasOwn(request.body, "isActive") || Object.hasOwn(request.body, "contactDetailsVerified"))) {
    throw new AppError(403, "Only a platform administrator can change hospital activation or verification status.");
  }
  if (request.body.contactDetailsVerified === true) {
    const currentAddress = existing.address?.toObject ? existing.address.toObject() : existing.address || {};
    const address = { ...currentAddress, ...request.body.address };
    const hasPublicContact = Boolean(request.body.phone ?? existing.phone)
      || Boolean(request.body.emergencyPhone ?? existing.emergencyPhone)
      || Boolean(request.body.email ?? existing.email)
      || Boolean(address.line1 || address.city);
    if (!hasPublicContact) throw new AppError(400, "Add a real phone, email, or address before publishing hospital contact details.");
  }
  const hospital = await Hospital.findByIdAndUpdate(existing._id, { $set: request.body }, { new: true, runValidators: true });
  await writeAuditLog(request, "hospital.updated", "Hospital", id, { fields: Object.keys(request.body) });
  return response.json({ hospital });
}

export async function managementHandler39(request, response) {
  const id = parseId(request.params.id);
  const hospital = await findManagedHospital(request, id);
  hospital.image = await uploadHospitalImage(request.file, id.toString());
  await hospital.save();
  await writeAuditLog(request, "hospital.image_updated", "Hospital", hospital._id);
  return response.json({ hospital });
}

export async function managementHandler43(request, response) {
  const id = parseId(request.params.id);
  const hospital = await findManagedHospital(request, id);
  if ((hospital.images || []).length >= 12) throw new AppError(409, "A hospital gallery can contain up to 12 images.");
  const image = await uploadHospitalGalleryImage(request.file, id.toString());
  hospital.images = [...new Set([...(hospital.images || []), image])];
  await hospital.save();
  await writeAuditLog(request, "hospital.gallery_image_added", "Hospital", hospital._id);
  return response.status(201).json({ hospital });
}

export async function managementHandler44(request, response) {
  const id = parseId(request.params.id);
  const hospital = await findManagedHospital(request, id);
  hospital.isActive = false;
  await hospital.save();
  await writeAuditLog(request, "hospital.deactivated", "Hospital", hospital._id);
  return response.json({ hospital });
}

export async function managementHandler40(request, response) {
  const department = await findManagedDepartment(request, request.params.id);
  department.image = await uploadDepartmentImage(request.file, department._id.toString());
  await department.save();
  await writeAuditLog(request, "department.image_updated", "Department", department._id);
  const populated = await Department.findById(department._id).populate("hospital", "name");
  const [result] = await departmentManagementDtos([populated]);
  return response.json({ department: result });
}

export async function managementHandler41(request, response) {
  const department = await findManagedDepartment(request, request.params.id);
  const [doctorCount, bedCount, appointmentCount] = await Promise.all([
    Doctor.countDocuments({ department: department._id }),
    Bed.countDocuments({ department: department._id }),
    Appointment.countDocuments({ department: department._id }),
  ]);
  if (doctorCount || bedCount || appointmentCount) {
    throw new AppError(
      409,
      `Reassign linked records before deleting this department (${doctorCount} doctors, ${bedCount} beds, ${appointmentCount} appointments).`,
    );
  }
  if (department.image) await deleteDepartmentImage(department._id.toString());
  await Department.deleteOne({ _id: department._id });
  await writeAuditLog(request, "department.deleted", "Department", department._id, {
    hospitalId: department.hospital.toString(),
  });
  return response.json({ message: "Department deleted." });
}

export async function managementHandler14(request, response) {
  const id = parseId(request.params.id);
  const hospital = await findManagedHospital(request, id);

  hospital.bedInventory = {
    ...request.body,
    updatedAt: new Date(),
    updatedBy: request.user._id,
  };
  await hospital.save();
  await writeAuditLog(request, "hospital.bed_inventory.updated", "Hospital", hospital._id, {
    totalBeds: request.body.totalBeds,
    occupiedBeds: request.body.occupiedBeds,
    icuTotalBeds: request.body.icuTotalBeds,
    icuOccupiedBeds: request.body.icuOccupiedBeds,
    emergencyTotalBeds: request.body.emergencyTotalBeds,
    emergencyOccupiedBeds: request.body.emergencyOccupiedBeds,
  });
  return response.json({ message: "Bed inventory updated." });
}

export async function managementHandler15(request, response) {
  const { assignedDoctors = [], ...details } = request.body;
  const hospitalId = details.hospital;
  const scope = departmentHospitalFilter(request.user);
  if (scope.hospital && scope.hospital !== hospitalId) {
    throw new AppError(403, "You can only manage departments at your assigned hospital.");
  }
  if (!await Hospital.exists({ _id: hospitalId, isActive: true })) throw new AppError(404, "An active hospital was not found.");
  details.normalizedName = normalizeDepartmentName(details.name);
  if (details.status) details.isActive = details.status === "active";
  else details.status = details.isActive === false ? "inactive" : "active";
  if (!details.departmentCode) delete details.departmentCode;
  else details.departmentCode = details.departmentCode.trim().toUpperCase();
  await assertDepartmentNameAvailable(hospitalId, details.name);
  await assertDepartmentCodeAvailable(hospitalId, details.departmentCode);
  await assertDepartmentDoctorsBelongToHospital(hospitalId, assignedDoctors);
  let department;
  try {
    department = await Department.create(details);
  } catch (error) {
    throw departmentWriteConflict(error);
  }
  await assignDepartmentDoctors(department, assignedDoctors);
  await writeAuditLog(request, "department.created", "Department", department._id, {
    hospitalId: hospitalId.toString(),
    assignedDoctorCount: assignedDoctors.length,
  });
  const populated = await Department.findById(department._id).populate("hospital", "name");
  const [result] = await departmentManagementDtos([populated]);
  return response.status(201).json({ department: result });
}

export async function managementHandler16(request, response) {
  const department = await findManagedDepartment(request, request.params.id);
  const { assignedDoctors, ...changes } = request.body;
  const hospitalId = assignedHospital(request.user);
  if (hospitalId && changes.hospital && changes.hospital !== hospitalId) {
    throw new AppError(403, "You can only keep this department at your assigned hospital.");
  }
  if (changes.name !== undefined) await assertDepartmentNameAvailable(department.hospital, changes.name, department._id);
  if (Object.hasOwn(changes, "departmentCode")) {
    if (!changes.departmentCode) changes.departmentCode = undefined;
    else changes.departmentCode = changes.departmentCode.trim().toUpperCase();
    await assertDepartmentCodeAvailable(department.hospital, changes.departmentCode, department._id);
  }
  department.normalizedName = normalizeDepartmentName(changes.name || department.name);
  if (Object.hasOwn(changes, "status")) {
    department.status = changes.status;
    department.isActive = changes.status === "active";
  } else if (Object.hasOwn(changes, "isActive")) {
    department.isActive = changes.isActive;
    department.status = changes.isActive ? "active" : "inactive";
  }
  if (assignedDoctors !== undefined) {
    await assertDepartmentDoctorsBelongToHospital(department.hospital, assignedDoctors);
  }
  Object.assign(department, changes);
  try {
    await department.save();
  } catch (error) {
    throw departmentWriteConflict(error);
  }
  if (assignedDoctors !== undefined) await assignDepartmentDoctors(department, assignedDoctors);
  await writeAuditLog(request, "department.updated", "Department", department._id, {
    fields: Object.keys(request.body),
  });
  const populated = await Department.findById(department._id).populate("hospital", "name");
  const [result] = await departmentManagementDtos([populated]);
  return response.json({ department: result });
}

export async function managementHandler17(request, response) {
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const tomorrow = new Date(today);
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  const since = new Date(today);
  since.setUTCDate(since.getUTCDate() - 29);
  const hospitalId = assignedHospital(request.user);
  const hospitalValue = hospitalId ? (request.user.hospital?._id || request.user.hospital) : null;
  const hospitalFilter = hospitalId ? { hospital: hospitalValue } : {};
  const activeEmergencyStatuses = ["requested", "acknowledged", "in-progress"];
  const appointmentRevenuePipeline = [
    { $match: { status: "paid" } },
    ...(hospitalId ? [
      { $lookup: { from: "appointments", localField: "appointment", foreignField: "_id", as: "appointmentRecord" } },
      { $unwind: "$appointmentRecord" },
      { $match: { "appointmentRecord.hospital": hospitalValue } },
    ] : []),
    { $group: { _id: null, total: { $sum: "$amount" } } },
  ];
  const [
    totalPatients,
    totalDoctors,
    totalAppointments,
    totalHospitals,
    todayAppointments,
    statusCounts,
    pendingDoctorApprovals,
    activeEmergencyRequests,
    ambulanceRequests,
    revenue,
    bySpeciality,
    daily,
    hospitalPerformance,
    doctorPerformance,
  ] = await Promise.all([
    hospitalId ? Patient.countDocuments({ _id: { $in: await Appointment.distinct("patient", hospitalFilter) } }) : Patient.countDocuments(),
    Doctor.countDocuments({ ...hospitalFilter, isActive: true, $or: [{ approvalStatus: "approved" }, { approvalStatus: { $exists: false } }] }),
    Appointment.countDocuments(hospitalFilter),
    Hospital.countDocuments({ isActive: true, ...managedHospitalFilter(request.user) }),
    Appointment.countDocuments({ ...hospitalFilter, date: { $gte: today, $lt: tomorrow } }),
    Appointment.aggregate([{ $match: hospitalFilter }, { $group: { _id: "$status", count: { $sum: 1 } } }]),
    Doctor.countDocuments({ ...hospitalFilter, approvalStatus: "pending" }),
    EmergencyRequest.countDocuments({ ...hospitalFilter, status: { $in: activeEmergencyStatuses } }),
    EmergencyRequest.countDocuments({ ...hospitalFilter, type: "ambulance", status: { $in: activeEmergencyStatuses } }),
    Payment.aggregate(appointmentRevenuePipeline),
    Appointment.aggregate([{ $match: { ...hospitalFilter, date: { $gte: since }, status: { $nin: ["cancelled", "rejected"] } } }, { $lookup: { from: "doctors", localField: "doctor", foreignField: "_id", as: "doctor" } }, { $unwind: "$doctor" }, { $group: { _id: "$doctor.speciality", appointments: { $sum: 1 } } }, { $sort: { appointments: -1 } }, { $limit: 8 }]),
    Appointment.aggregate([{ $match: { ...hospitalFilter, date: { $gte: since }, status: { $nin: ["cancelled", "rejected"] } } }, { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$date" } }, appointments: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
    Appointment.aggregate([{ $match: { ...hospitalFilter, date: { $gte: since }, status: { $nin: ["cancelled", "rejected"] }, hospital: { $exists: true } } }, { $group: { _id: "$hospital", appointments: { $sum: 1 } } }, { $sort: { appointments: -1 } }, { $limit: 5 }, { $lookup: { from: "hospitals", localField: "_id", foreignField: "_id", as: "hospital" } }, { $unwind: "$hospital" }, { $project: { _id: "$hospital._id", name: "$hospital.name", appointments: 1 } }]),
    Appointment.aggregate([{ $match: { ...hospitalFilter, date: { $gte: since }, status: "completed" } }, { $group: { _id: "$doctor", completedAppointments: { $sum: 1 } } }, { $sort: { completedAppointments: -1 } }, { $limit: 5 }, { $lookup: { from: "doctors", localField: "_id", foreignField: "_id", as: "doctor" } }, { $unwind: "$doctor" }, { $project: { _id: "$doctor._id", name: "$doctor.name", speciality: "$doctor.speciality", completedAppointments: 1 } }]),
  ]);
  const count = daily.reduce((total, item) => total + item.appointments, 0);
  const appointmentCounts = Object.fromEntries(statusCounts.map(({ _id, count: statusCount }) => [_id, statusCount]));
  return response.json({
    metrics: {
      totalPatients,
      totalDoctors,
      totalHospitals,
      totalAppointments,
      todayAppointments,
      pendingAppointments: appointmentCounts.pending || 0,
      confirmedAppointments: appointmentCounts.confirmed || 0,
      completedAppointments: appointmentCounts.completed || 0,
      cancelledAppointments: appointmentCounts.cancelled || 0,
      pendingDoctorApprovals,
      activeEmergencyRequests,
      ambulanceRequests,
      revenue: revenue[0]?.total || 0,
    },
    demand: {
      periodDays: 30,
      daily,
      specialties: bySpeciality,
      hospitals: hospitalPerformance,
      doctors: doctorPerformance,
      forecastNext30Days: Math.round(count / 30 * 30),
    },
  });
}

export async function managementHandler18(request, response) {
  const page = Math.max(Number(request.query.page) || 1, 1);
  const filter = request.user.role === "hospital_admin"
    ? { role: { $in: ["nurse", "receptionist"] }, hospital: assignedHospital(request.user) }
    : {};
  const userFields = ["staff_admin", "admin", "super_admin"].includes(request.user.role)
    ? "name email role isActive createdAt hospital +lockedUntil"
    : "name email role isActive createdAt hospital";
  const users = await User.find(filter).select(userFields).populate("hospital", "name").sort({ createdAt: -1 }).skip((page - 1) * 25).limit(25);
  return response.json({ users, page, pageSize: 25 });
}

export async function managementHandler19(request, response) {
  const assignedId = assignedHospital(request.user);
  if (assignedId && request.body.hospitalId !== assignedId) {
    throw new AppError(403, "You can only add receptionists to your assigned hospital.");
  }
  const hospital = await Hospital.findOne({ _id: assignedId || request.body.hospitalId, isActive: true }).select("_id name");
  if (!hospital) throw new AppError(404, "An active hospital was not found.");
  const user = await User.create({
    name: request.body.name,
    email: request.body.email,
    phone: request.body.phone,
    role: "receptionist",
    hospital: hospital._id,
    passwordHash: await bcrypt.hash(request.body.password, 12),
  });
  await writeAuditLog(request, "receptionist.created", "User", user._id, { hospitalId: hospital._id.toString() });
  return response.status(201).json({
    user: {
      _id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      isActive: user.isActive,
      hospital,
    },
  });
}

export async function managementHandler20(request, response) {
  const hospital = await Hospital.findOne({ _id: request.body.hospitalId, isActive: true }).select("_id name verificationStatus");
  if (!hospital) throw new AppError(404, "An active hospital was not found.");
  if (hospital.verificationStatus && hospital.verificationStatus !== "approved") {
    throw new AppError(409, "Hospital must be approved before creating a Hospital Admin.");
  }
  if (await User.exists({ email: request.body.email })) throw new AppError(409, "An account with this email already exists.");
  const user = await User.create({
    name: request.body.name,
    email: request.body.email,
    phone: request.body.phone,
    role: "hospital_admin",
    hospital: hospital._id,
    passwordHash: await bcrypt.hash(request.body.password, 12),
  });
  await writeAuditLog(request, "hospital_admin.created", "User", user._id, { hospitalId: hospital._id.toString() });
  return response.status(201).json({
    user: {
      _id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      isActive: user.isActive,
      hospital,
    },
  });
}

export async function managementHandler21(request, response) {
  const id = parseId(request.params.id);
  const user = await User.findById(id).select("+tokenVersion");
  if (!user || user.role !== "receptionist") throw new AppError(404, "Receptionist account was not found.");
  const hospital = await Hospital.findOne({ _id: request.body.hospitalId, isActive: true }).select("_id name");
  if (!hospital) throw new AppError(404, "An active hospital was not found.");
  const hospitalChanged = user.hospital?.toString() !== hospital._id.toString();
  user.hospital = hospital._id;
  if (hospitalChanged) {
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    await user.save();
    request.app.locals.io?.in(user._id.toString()).disconnectSockets(true);
  }
  await writeAuditLog(request, "receptionist.hospital_assigned", "User", user._id, { hospitalId: hospital._id.toString() });
  return response.json({
    user: {
      _id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      isActive: user.isActive,
      hospital,
    },
  });
}

export async function managementHandler22(request, response) {
  const hospitalId = assignedHospital(request.user);
  const filter = hospitalId
    ? { _id: { $in: await Appointment.distinct("patient", { hospital: hospitalId }) } }
    : {};
  await writeAuditLog(request, "patients.exported", "Patient");
  response.setHeader("Content-Type", "text/csv; charset=utf-8");
  response.setHeader("Content-Disposition", 'attachment; filename="patients.csv"');
  response.write("Patient ID,Name,Email,Phone,Date of birth,Gender,Registered at,Account status\r\n");
  const cursor = Patient.find(filter).sort({ createdAt: -1 }).populate(patientPopulate).cursor();
  for await (const patient of cursor) {
    if (request.destroyed) break;
    const user = patient.user;
    const row = [
      patient._id,
      user?.name,
      user?.email,
      patient.phone || user?.phone,
      patient.dateOfBirth?.toISOString().slice(0, 10),
      patient.gender,
      user?.createdAt?.toISOString(),
      user?.isActive ? "active" : "inactive",
    ].map(csvCell).join(",");
    if (!response.write(`${row}\r\n`)) await new Promise((resolve) => response.once("drain", resolve));
  }
  return response.end();
}

export async function managementHandler23(request, response) {
  const page = Math.max(Number(request.query.page) || 1, 1);
  const pageSize = Math.min(Math.max(Number(request.query.pageSize) || 25, 1), 100);
  const search = String(request.query.search || "").trim().slice(0, 100);
  const clauses = [];
  const hospitalId = assignedHospital(request.user);
  if (hospitalId) {
    clauses.push({ _id: { $in: await Appointment.distinct("patient", { hospital: hospitalId }) } });
  }
  if (search) {
    const expression = new RegExp(escapeRegex(search), "i");
    const userFilter = { role: "patient", $or: [{ name: expression }, { email: expression }, { phone: expression }] };
    const [users, exactPatient] = await Promise.all([
      User.find(userFilter).select("_id"),
      /^[a-f\d]{24}$/i.test(search) ? Patient.findById(search).select("_id") : null,
    ]);
    clauses.push({
      $or: [
        { user: { $in: users.map((item) => item._id) } },
        { phone: expression },
        ...(exactPatient ? [{ _id: exactPatient._id }] : []),
      ],
    });
  }
  const filter = clauses.length > 1 ? { $and: clauses } : clauses[0] || {};
  const [patients, total] = await Promise.all([
    Patient.find(filter).sort({ createdAt: -1 }).skip((page - 1) * pageSize).limit(pageSize).populate(patientPopulate),
    Patient.countDocuments(filter),
  ]);
  await writeAuditLog(request, "patients.listed", "Patient", undefined, { page, pageSize, resultCount: patients.length });
  return response.json({ patients, page, pageSize, total, totalPages: Math.ceil(total / pageSize) });
}

export async function managementHandler24(request, response) {
  const { name, email, phone, password, ...details } = request.body;
  const user = await User.create({ name, email, phone, role: "patient", passwordHash: await bcrypt.hash(password, 12) });
  try {
    const patient = await Patient.create({ ...details, phone, user: user._id });
    await writeAuditLog(request, "patient.created", "Patient", patient._id);
    return response.status(201).json({ patient: await Patient.findById(patient._id).populate(patientPopulate) });
  } catch (error) {
    await User.deleteOne({ _id: user._id });
    throw error;
  }
}

export async function managementHandler25(request, response) {
  const id = parseId(request.params.id);
  const hospitalFilter = assignedHospitalFilter(request.user);
  if (request.user.role === "hospital_admin" && !await Appointment.exists({ patient: id, ...hospitalFilter })) {
    throw new AppError(404, "Patient was not found.");
  }
  const patient = await Patient.findById(id).populate(patientPopulate);
  if (!patient) throw new AppError(404, "Patient was not found.");
  const appointmentIds = await Appointment.distinct("_id", { patient: id, ...hospitalFilter });
  const [appointments, payments] = await Promise.all([
    Appointment.find({ patient: id, ...hospitalFilter }).sort({ date: -1 }).limit(50).populate(appointmentPopulate),
    Payment.find({ patient: id, appointment: { $in: appointmentIds } }).select("appointment amount currency status createdAt").sort({ createdAt: -1 }).limit(50),
  ]);
  await writeAuditLog(request, "patient.profile_viewed", "Patient", id);
  return response.json({ patient, appointments, payments });
}

export async function managementHandler26(request, response) {
  const id = parseId(request.params.id);
  const hospitalFilter = assignedHospitalFilter(request.user);
  if (request.user.role === "hospital_admin" && !await Appointment.exists({ patient: id, ...hospitalFilter })) {
    throw new AppError(404, "Patient was not found.");
  }
  const patient = await Patient.findById(id);
  if (!patient) throw new AppError(404, "Patient was not found.");
  const { name, email, phone, ...details } = request.body;
  if (name !== undefined) await User.updateOne({ _id: patient.user }, { $set: { name } });
  if (email !== undefined) await User.updateOne({ _id: patient.user }, { $set: { email } }, { runValidators: true });
  if (phone !== undefined) {
    patient.phone = phone;
    await User.updateOne(
      { _id: patient.user },
      { $set: { phone, phoneIdentity: phone.replace(/\D/g, "") || undefined } },
    );
  }
  Object.assign(patient, details);
  await patient.save();
  await writeAuditLog(request, "patient.updated", "Patient", id, { fields: Object.keys(request.body) });
  return response.json({ patient: await Patient.findById(id).populate(patientPopulate) });
}

export async function managementHandler27(_request, response) {
  const subscriptions = await NewsletterSubscription.find({ status: "subscribed" }).sort({ subscribedAt: -1 }).limit(500);
  return response.json({ subscriptions });
}

export async function managementHandler28(request, response) {
  const id = parseId(request.params.id);
  if (id.toString() === request.user._id.toString() && !request.body.isActive) throw new AppError(400, "You can’t deactivate your own administrator account.");
  const userFilter = {
    _id: id,
    ...(request.user.role === "hospital_admin" ? {
      role: { $in: ["nurse", "receptionist"] },
      hospital: assignedHospital(request.user),
    } : {}),
  };
  const user = await User.findOneAndUpdate(userFilter, { $set: { isActive: request.body.isActive } }, { new: true }).select("name email role isActive");
  if (!user) throw new AppError(404, "User was not found.");
  if (user.role === "doctor") {
    const doctor = await Doctor.findOne({ user: user._id });
    if (doctor) {
      doctor.isActive = request.body.isActive && (!doctor.approvalStatus || doctor.approvalStatus === "approved");
      await doctor.save();
    }
  }
  if (user.role === "patient") {
    const patient = await Patient.findOne({ user: user._id }).select("_id");
    if (patient) await writeAuditLog(request, "patient.account_status_updated", "Patient", patient._id, { isActive: user.isActive });
  }
  if (["nurse", "receptionist"].includes(user.role)) {
    await writeAuditLog(request, "staff.account_status_updated", "User", user._id, {
      role: user.role,
      isActive: user.isActive,
      hospitalId: user.hospital?.toString(),
    });
  }
  return response.json({ user });
}

export async function managementHandler29(request, response) {
  const page = Math.max(Number(request.query.page) || 1, 1);
  const pageSize = Math.min(Math.max(Number(request.query.pageSize) || 25, 1), 100);
  const filter = await buildAdminAppointmentFilter(request.query, request.user);
  const [appointments, total] = await Promise.all([
    Appointment.find(filter).sort({ date: -1, createdAt: -1 }).skip((page - 1) * pageSize).limit(pageSize).populate(appointmentPopulate),
    Appointment.countDocuments(filter),
  ]);
  const operationalAppointments = request.user.role === "nurse"
    ? appointments.map((appointment) => ({
      _id: appointment._id,
      date: appointment.date,
      slot: appointment.slot,
      status: appointment.status,
      visitType: appointment.visitType,
      patient: appointment.patient?.user?.name ? { user: { name: appointment.patient.user.name } } : null,
      doctor: appointment.doctor ? { name: appointment.doctor.name, speciality: appointment.doctor.speciality } : null,
      hospital: appointment.hospital?.name ? { name: appointment.hospital.name } : null,
    }))
    : appointments;
  return response.json({ appointments: operationalAppointments, page, pageSize, total, totalPages: Math.ceil(total / pageSize) });
}

export async function managementHandler30(request, response) {
  const filter = await buildAdminAppointmentFilter(request.query, request.user);
  await writeAuditLog(request, "appointments.exported", "Appointment", undefined, {
    status: request.query.status || "",
    from: request.query.from || "",
    to: request.query.to || "",
  });
  response.setHeader("Content-Type", "text/csv; charset=utf-8");
  response.setHeader("Content-Disposition", 'attachment; filename="appointments.csv"');
  response.write("Appointment ID,Patient,Doctor,Hospital,Date,Local time,Status,Visit type,Fee (INR),Payment status\r\n");
  const cursor = Appointment.find(filter).sort({ date: -1, createdAt: -1 }).populate(appointmentPopulate).cursor({ batchSize: 100 });
  for await (const appointment of cursor) {
    if (request.destroyed) break;
    const row = [
      appointment._id,
      appointment.patient?.user?.name,
      appointment.doctor?.name,
      appointment.hospital?.name,
      appointment.date?.toISOString().slice(0, 10),
      appointment.slot,
      appointment.status,
      appointment.visitType,
      appointment.amount,
      appointment.paymentStatus,
    ].map(csvCell).join(",");
    if (!response.write(`${row}\r\n`)) await new Promise((resolve) => response.once("drain", resolve));
  }
  return response.end();
}

export async function managementHandler31(request, response) {
  const id = parseId(request.params.id);
  if (request.user.role === "hospital_admin" && ["in-consultation", "completed"].includes(request.body.status)) {
    throw new AppError(403, "Only the assigned doctor can start or complete a consultation.");
  }
  const appointmentFilter = { _id: id, ...assignedHospitalFilter(request.user) };
  const appointment = await Appointment.findOne(appointmentFilter);
  if (!appointment) throw new AppError(404, "Appointment was not found.");
  if (!appointmentTransitions[appointment.status]?.includes(request.body.status)) {
    throw new AppError(409, `An appointment cannot move from ${appointment.status} to ${request.body.status}.`);
  }
  const doctor = await Doctor.findById(appointment.doctor).populate("hospital", "timeZone");
  if (!doctor) throw new AppError(404, "The assigned doctor was not found.");
  if (request.body.status === "checked-in" && appointment.date.toISOString().slice(0, 10) !== hospitalClock(doctor.hospital?.timeZone || "Asia/Kolkata").date) {
    throw new AppError(400, "Patients can only be checked in on the appointment date.");
  }
  if (request.body.status === "in-consultation" && appointment.status === "confirmed" && appointment.visitType !== "online") {
    throw new AppError(409, "Check the patient in before starting an in-person consultation.");
  }
  if (request.body.status === "in-consultation" && !isPastSlot(appointment.date, appointment.slot, doctor.hospital?.timeZone || "Asia/Kolkata")) {
    throw new AppError(400, "A consultation can only start at or after the appointment time.");
  }
  if (request.body.status === "no-show" && !isPastSlot(appointment.date, appointment.slot, doctor.hospital?.timeZone || "Asia/Kolkata")) {
    throw new AppError(400, "A patient can only be marked as a no-show after the appointment start time.");
  }
  const previousStatus = appointment.status;
  const queueClaimed = request.body.status === "in-consultation";
  if (queueClaimed) {
    const queue = await getQueueSnapshot(appointment.doctor, appointment.date, doctor.averageConsultationMinutes || 15);
    if (queue.currentServing || findNextCallableAppointment(queue, doctor.hospital?.timeZone || "Asia/Kolkata")?.appointmentId !== appointment._id.toString()) {
      throw new AppError(409, "Call patients in queue order after their appointment time.");
    }
    await claimQueueForConsultation(appointment.doctor, appointment.date, appointment._id);
  }
  const updated = await Appointment.findOneAndUpdate(
    { ...appointmentFilter, status: previousStatus },
    transitionUpdate(request.body.status, request.user._id, request.body.reason),
    { new: true, runValidators: true },
  );
  if (!updated) {
    if (queueClaimed) await releaseQueueConsultation(appointment.doctor, appointment.date, appointment._id);
    throw new AppError(409, "This appointment changed. Refresh and try again.");
  }
  if (["rejected", "cancelled", "no-show"].includes(updated.status)) {
    await releaseAppointmentSlot(updated);
    await cancelUnpaidAppointmentPayments(updated._id, request.user._id, `Appointment ${updated.status}.`);
  }
  if (updated.status === "completed") await releaseQueueConsultation(updated.doctor, updated.date, updated._id);
  await writeAuditLog(request, "appointment.status_updated", "Appointment", id, { from: previousStatus, to: updated.status, reason: request.body.reason || "" });
  await notifyAppointment(updated, "Appointment status updated", `Your appointment status is now ${updated.status}.`, request, updated.status);
  await publishClinicQueueUpdate(updated.doctor, updated.date, request.app.locals.io, doctor.averageConsultationMinutes || 15, doctor.hospital?.timeZone || "Asia/Kolkata");
  return response.json({ appointment: await Appointment.findById(id).populate(appointmentPopulate) });
}

export async function managementHandler32(request, response) {
  const id = parseId(request.params.id);
  const appointmentFilter = { _id: id, ...assignedHospitalFilter(request.user) };
  const appointment = await Appointment.findOne(appointmentFilter);
  if (!appointment || !["pending", "confirmed"].includes(appointment.status)) throw new AppError(404, "An active appointment was not found.");
  const nextDate = new Date(`${request.body.date}T00:00:00.000Z`);
  const nextSlot = request.body.slot;
  if (appointment.date.toISOString() === nextDate.toISOString() && appointment.slot === nextSlot) {
    throw new AppError(400, "Choose a different appointment time.");
  }
  const doctor = await Doctor.findById(appointment.doctor).populate("hospital", "timeZone");
  if (!doctor || !doctor.isActive) throw new AppError(404, "The assigned doctor is unavailable.");
  if (isPastSlot(appointment.date, appointment.slot, doctor.hospital?.timeZone || "Asia/Kolkata")) throw new AppError(400, "Past appointments can’t be rescheduled.");
  if (isPastSlot(request.body.date, nextSlot, doctor.hospital?.timeZone || "Asia/Kolkata")) {
    throw new AppError(400, "Choose a future appointment time.");
  }
  const reservation = await DoctorAvailability.findOneAndUpdate(
    { doctor: appointment.doctor, date: nextDate, isBlocked: { $ne: true }, slots: { $elemMatch: { startAt: nextSlot, isBooked: false } } },
    { $set: { "slots.$.isBooked": true, "slots.$.appointment": appointment._id } },
    { new: true },
  );
  if (!reservation) throw new AppError(409, "That time is no longer available. Choose another opening.");
  let nextQueueToken;
  try {
    nextQueueToken = await allocateQueueToken(appointment.doctor, nextDate);
  } catch (error) {
    await releaseAppointmentSlot({ doctor: appointment.doctor, date: nextDate, slot: nextSlot, _id: appointment._id });
    throw error;
  }
  const oldDate = appointment.date;
  const oldSlot = appointment.slot;
  const updated = await Appointment.findOneAndUpdate(
    { ...appointmentFilter, status: appointment.status, date: oldDate, slot: oldSlot },
    {
      $set: {
        date: nextDate,
        slot: nextSlot,
        queueToken: nextQueueToken,
        activeSlotKey: `${appointment.doctor.toString()}:${request.body.date}:${nextSlot}`,
      },
      $unset: { queueApproachingNotifiedAt: 1 },
      $push: { statusHistory: rescheduleHistory(appointment.status, request.user._id, oldDate, oldSlot, nextDate, nextSlot) },
    },
    { new: true, runValidators: true },
  );
  if (!updated) {
    await releaseAppointmentSlot({ doctor: appointment.doctor, date: nextDate, slot: nextSlot, _id: appointment._id });
    throw new AppError(409, "This appointment changed. Refresh and try again.");
  }
  await releaseAppointmentSlot({ doctor: appointment.doctor, date: oldDate, slot: oldSlot, _id: appointment._id });
  await writeAuditLog(request, "appointment.rescheduled", "Appointment", id, {
    fromDate: oldDate.toISOString().slice(0, 10),
    fromSlot: oldSlot,
    toDate: request.body.date,
    toSlot: nextSlot,
  });
  await notifyAppointment(updated, "Appointment rescheduled", `Your appointment is now set for ${request.body.date} at ${nextSlot}.`, request, "rescheduled", oldDate);
  await publishClinicQueueUpdate(updated.doctor, oldDate, request.app.locals.io, doctor.averageConsultationMinutes || 15, doctor.hospital?.timeZone || "Asia/Kolkata");
  if (oldDate.valueOf() !== nextDate.valueOf()) {
    await publishClinicQueueUpdate(updated.doctor, nextDate, request.app.locals.io, doctor.averageConsultationMinutes || 15, doctor.hospital?.timeZone || "Asia/Kolkata");
  }
  return response.json({ appointment: await Appointment.findById(id).populate(appointmentPopulate) });
}

export async function managementHandler33(request, response) {
  const hospitalFilter = departmentHospitalFilter(request.user);
  return response.json({ doctors: await Doctor.find(hospitalFilter).select("+phone +licenseNumber").populate("hospital", "name").populate("department", "name") });
}

export async function managementHandler34(request, response) {
  const doctor = await findManagedDoctor(request, request.params.id);
  doctor.image = await uploadDoctorImage(request.file, doctor._id.toString());
  await doctor.save();
  return response.json({ doctor });
}

export async function managementHandler35(request, response) {
  const { email, password, ...details } = request.body;
  if (Boolean(email) !== Boolean(password)) return response.status(400).json({ message: "Provide both email and password to create a doctor sign-in." });
  const hospitalId = assignedHospital(request.user) || details.hospital;
  if (request.user.role === "hospital_admin" && details.hospital !== hospitalId) {
    throw new AppError(403, "You can only add doctors to your assigned hospital.");
  }
  details.hospital = hospitalId;
  if (!await Hospital.exists({ _id: hospitalId, isActive: true })) throw new AppError(404, "An active hospital was not found.");
  if (details.department && !await Department.exists({ _id: details.department, hospital: hospitalId, isActive: true })) throw new AppError(404, "An active department for this hospital was not found.");
  let user;
  if (email) {
    user = await User.create({ name: details.name, email: email.toLowerCase(), phone: details.phone, role: "doctor", passwordHash: await bcrypt.hash(password, 12) });
  }
  try {
    const doctor = await Doctor.create({ ...details, user: user?._id, approvalStatus: "approved" });
    return response.status(201).json({ doctor });
  } catch (error) {
    if (user) await User.deleteOne({ _id: user._id });
    throw error;
  }
}

export async function managementHandler36(request, response) {
  const doctor = await findManagedDoctor(request, request.params.id);
  if (request.body.status === "approved" && doctor.user && !await User.exists({ _id: doctor.user, isActive: true })) {
    throw new AppError(409, "Reactivate this doctor account before approving the registration.");
  }
  doctor.approvalStatus = request.body.status;
  doctor.isActive = request.body.status === "approved";
  await doctor.save();
  return response.json({ doctor: await Doctor.findById(doctor._id).select("+phone +licenseNumber").populate("hospital", "name").populate("department", "name") });
}

export async function managementHandler37(request, response) {
  const existing = await findManagedDoctor(request, request.params.id);
  const id = existing._id;
  const assignedId = assignedHospital(request.user);
  if (assignedId && request.body.hospital && request.body.hospital !== assignedId) {
    throw new AppError(403, "You can only assign doctors to your assigned hospital.");
  }
  const hospitalId = request.body.hospital || existing.hospital;
  if (request.body.hospital && !await Hospital.exists({ _id: hospitalId, isActive: true })) throw new AppError(404, "An active hospital was not found.");
  if (request.body.department && !await Department.exists({ _id: request.body.department, hospital: hospitalId, isActive: true })) throw new AppError(404, "An active department for this hospital was not found.");
  const doctor = await Doctor.findOneAndUpdate(
    { _id: id, ...departmentHospitalFilter(request.user) },
    { $set: request.body },
    { new: true, runValidators: true },
  );
  if (!doctor) throw new AppError(404, "Doctor was not found.");
  if (doctor.user && typeof request.body.isActive === "boolean") {
    await User.updateOne({ _id: doctor.user }, { $set: { isActive: request.body.isActive } });
  }
  return response.json({ doctor: await Doctor.findById(doctor._id).select("+phone +licenseNumber").populate("hospital", "name").populate("department", "name") });
}

export async function managementHandler42(request, response) {
  const doctor = await findManagedDoctor(request, request.params.id);
  const linkedAppointments = await Appointment.countDocuments({
    doctor: doctor._id,
    status: { $nin: ["cancelled", "rejected"] },
  });
  if (linkedAppointments > 0) {
    throw new AppError(409, "This doctor has active appointment history. Deactivate the doctor instead of deleting it.");
  }
  await Department.updateMany({ assignedDoctors: doctor._id }, { $pull: { assignedDoctors: doctor._id } });
  await DoctorAvailability.deleteMany({ doctor: doctor._id });
  if (doctor.user) await User.deleteOne({ _id: doctor.user });
  await Doctor.deleteOne({ _id: doctor._id });
  await writeAuditLog(request, "doctor.deleted", "Doctor", doctor._id, { name: doctor.name });
  return response.json({ message: "Doctor deleted." });
}

export async function managementHandler45(request, response) {
  const page = Math.max(Number(request.query.page) || 1, 1);
  const pageSize = Math.min(Math.max(Number(request.query.pageSize) || 25, 1), 100);
  const filter = {};
  const action = String(request.query.action || "").trim();
  if (action) filter.action = new RegExp(`^${escapeRegex(action.slice(0, 100))}$`, "i");
  const [entries, total] = await Promise.all([
    AuditLog.find(filter).populate("actor", "name email role").sort({ createdAt: -1 }).skip((page - 1) * pageSize).limit(pageSize).lean(),
    AuditLog.countDocuments(filter),
  ]);
  return response.json({
    logs: entries.map((entry) => ({
      id: entry._id,
      actor: entry.actor ? { name: entry.actor.name, email: entry.actor.email, role: entry.actor.role } : null,
      action: entry.action,
      resourceType: entry.resourceType,
      resourceId: entry.resourceId,
      metadata: entry.metadata,
      createdAt: entry.createdAt,
    })),
    page,
    pageSize,
    total,
    totalPages: Math.ceil(total / pageSize),
  });
}

export async function managementHandler46(request, response) {
  const id = parseId(request.params.id);
  const user = await User.findById(id).select("+failedLoginAttempts +lockedUntil");
  if (!user) throw new AppError(404, "User was not found.");

  const wasLocked = Boolean(user.lockedUntil && user.lockedUntil.getTime() > Date.now());
  const previousFailedLoginAttempts = user.failedLoginAttempts || 0;
  user.failedLoginAttempts = 0;
  user.lockedUntil = null;
  await user.save();
  await writeAuditLog(request, "user.account_unlocked", "User", user._id, {
    wasLocked,
    previousFailedLoginAttempts,
  });

  return response.json({
    message: "Account login lock cleared.",
    user: {
      id: user._id,
      email: user.email,
      role: user.role,
      failedLoginAttempts: 0,
      lockedUntil: null,
    },
  });
}

export async function managementHandler47(request, response) {
  const assignedId = assignedHospital(request.user);
  if (assignedId && request.body.hospitalId !== assignedId) {
    throw new AppError(403, "You can only add nurses to your assigned hospital.");
  }
  const hospital = await Hospital.findOne({ _id: assignedId || request.body.hospitalId, isActive: true }).select("_id name");
  if (!hospital) throw new AppError(404, "An active hospital was not found.");
  if (await User.exists({ email: request.body.email })) {
    throw new AppError(409, "An account with this email already exists.");
  }
  const user = await User.create({
    name: request.body.name,
    email: request.body.email,
    phone: request.body.phone,
    role: "nurse",
    hospital: hospital._id,
    passwordHash: await bcrypt.hash(request.body.password, 12),
  });
  await Nurse.create({
    user: user._id,
    name: user.name,
    hospital: hospital._id,
    phone: user.phone,
    availabilityStatus: "available",
  });
  await writeAuditLog(request, "nurse.created", "User", user._id, { hospitalId: hospital._id.toString() });
  return response.status(201).json({
    user: {
      _id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      isActive: user.isActive,
      hospital,
    },
  });
}

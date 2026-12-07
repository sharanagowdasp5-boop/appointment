import { Appointment, AuditLog, Doctor, Hospital, Payment } from "../models/index.js";
import { AppError, asyncHandler, authorize, objectId, requireAuth } from "../middleware/index.js";
import { hospitalClock } from "../helpers/time.js";
import { getQueueSnapshot } from "../services/clinic-queue.js";
import { changeAppointmentStatus } from "./appointments.js";

async function assignedHospital(user) {
  if (!user.hospital) {
    throw new AppError(403, "Ask an administrator to assign your receptionist account to a hospital.");
  }
  const hospital = await Hospital.findOne({ _id: user.hospital, isActive: true }).select("_id name timeZone");
  if (!hospital) throw new AppError(403, "Your assigned hospital is unavailable. Contact an administrator.");
  return hospital;
}
function appointmentDateFor(hospital) {
  return new Date(`${hospitalClock(hospital.timeZone || "Asia/Kolkata").date}T00:00:00.000Z`);
}
function appointmentSummary(appointment) {
  const doctor = appointment.doctor || {};
  return {
    id: appointment._id.toString(),
    date: appointment.date,
    slot: appointment.slot,
    status: appointment.status,
    visitType: appointment.visitType,
    queueToken: appointment.queueToken ?? null,
    patientName: appointment.patientDetails?.fullName || "Patient",
    patientPhone: appointment.patientDetails?.phone || "",
    doctor: {
      name: doctor.name || "Doctor",
      speciality: doctor.speciality || "",
    },
  };
}
function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export async function receptionHandler1(request, response) {
  const hospital = await assignedHospital(request.user);
  const date = appointmentDateFor(hospital);
  const dateValue = date.toISOString().slice(0, 10);
  const page = Math.max(Number(request.query.page) || 1, 1);
  const pageSize = Math.min(Math.max(Number(request.query.pageSize) || 25, 1), 100);
  const filter = { hospital: hospital._id, date };
  const search = String(request.query.search || "").trim().slice(0, 100);
  if (search) {
    const escapedSearch = escapeRegex(search);
    filter.$or = [
      { "patientDetails.fullName": new RegExp(escapedSearch, "i") },
      { "patientDetails.phone": new RegExp(escapedSearch, "i") },
    ];
    if (objectId.safeParse(search).success) filter.$or.push({ _id: search });
  }

  const doctors = await Doctor.find({
    hospital: hospital._id,
    isActive: true,
    approvalStatus: { $ne: "rejected" },
  }).select("name speciality averageConsultationMinutes");
  const queues = await Promise.all(doctors.map(async (doctor) => {
    const queue = await getQueueSnapshot(doctor._id, date, doctor.averageConsultationMinutes || 15);
    return {
      doctor: {
        id: doctor._id.toString(),
        name: doctor.name,
        speciality: doctor.speciality,
        hospital: hospital.name,
      },
      queue: {
        ...queue,
        appointments: queue.appointments.map(({ patientUserId, ...appointment }) => appointment),
      },
    };
  }));
  const [appointments, total] = await Promise.all([
    Appointment.find(filter)
      .select("_id date slot status visitType queueToken doctor +patientDetails.fullName +patientDetails.phone")
      .populate({ path: "doctor", select: "name speciality" })
      .sort({ slot: 1, createdAt: 1 })
      .skip((page - 1) * pageSize)
      .limit(pageSize),
    Appointment.countDocuments(filter),
  ]);
  return response.json({
    hospital: { id: hospital._id.toString(), name: hospital.name },
    date: dateValue,
    appointments: appointments.map(appointmentSummary),
    page,
    pageSize,
    total,
    totalPages: Math.ceil(total / pageSize),
    queues: queues.filter(({ queue }) => queue.scheduledCount > 0),
  });
}

export async function receptionHandler2(request, response) {
  const hospital = await assignedHospital(request.user);
  const appointments = await Appointment.find({
    hospital: hospital._id,
    paymentMethod: "cash-at-hospital",
    paymentStatus: "pending",
    status: { $in: ["confirmed", "checked-in", "in-consultation", "completed"] },
  }).select("_id");
  if (!appointments.length) return response.json({ payments: [] });
  const records = await Payment.find({
    appointment: { $in: appointments.map(({ _id }) => _id) },
    paymentMethod: "cash-at-hospital",
    status: "pending",
  }).select("amount currency patient appointment")
    .sort({ createdAt: 1 })
    .populate({ path: "patient", select: "user", populate: { path: "user", select: "name" } })
    .populate({ path: "appointment", select: "date slot status doctor", populate: { path: "doctor", select: "name" } });
  return response.json({
    payments: records.map((payment) => ({
      id: payment._id.toString(),
      amount: payment.amount,
      currency: payment.currency,
      patientName: payment.patient?.user?.name || "Patient",
      appointment: payment.appointment ? {
        date: payment.appointment.date,
        slot: payment.appointment.slot,
        status: payment.appointment.status,
        doctor: payment.appointment.doctor?.name || "Doctor",
      } : null,
    })),
  });
}

export async function receptionHandler3(request, response) {
  const id = objectId.safeParse(request.params.id);
  if (!id.success) throw new AppError(400, "Enter a valid appointment ID.");
  const hospital = await assignedHospital(request.user);
  const appointment = await Appointment.findOne({ _id: id.data, hospital: hospital._id, date: appointmentDateFor(hospital) })
    .select("_id date slot status visitType queueToken doctor +patientDetails.fullName +patientDetails.phone")
    .populate({ path: "doctor", select: "name speciality" });
  if (!appointment) throw new AppError(404, "No appointment was found at your assigned hospital for today.");
  return response.json({ appointment: appointmentSummary(appointment) });
}

export async function receptionHandler4(request, response) {
  const id = objectId.safeParse(request.params.id);
  if (!id.success) throw new AppError(400, "Enter a valid appointment ID.");
  const hospital = await assignedHospital(request.user);
  const appointment = await Appointment.findOne({ _id: id.data, hospital: hospital._id, date: appointmentDateFor(hospital) })
    .select("_id status visitType queueToken");
  if (!appointment) throw new AppError(404, "No appointment was found at your assigned hospital for today.");
  if (appointment.visitType === "online") throw new AppError(409, "Online appointments cannot be checked in at reception.");
  if (appointment.status === "checked-in") {
    return response.json({ appointment: { id: appointment._id.toString(), status: appointment.status, queueToken: appointment.queueToken ?? null } });
  }
  if (appointment.status !== "confirmed") {
    throw new AppError(409, "Only confirmed appointments can be checked in.");
  }

  await changeAppointmentStatus(request, id.data, "checked-in");
  await AuditLog.create({
    actor: request.user._id,
    action: "appointment.checked_in",
    resourceType: "Appointment",
    resourceId: id.data,
    metadata: { hospitalId: hospital._id.toString() },
  });
  const updated = await Appointment.findOne({
    _id: id.data,
    hospital: hospital._id,
    date: appointmentDateFor(hospital),
  }).select("_id status queueToken");
  return response.json({
    appointment: {
      id: updated._id.toString(),
      status: updated.status,
      queueToken: updated.queueToken ?? null,
    },
  });
}

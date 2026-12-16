import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import {
  Appointment,
  AuditLog,
  ConsultationDraft,
  Department,
  Doctor,
  DoctorAvailability,
  DoctorSchedule,
  Hospital,
  LabReportAnalysis,
  MedicalAccessLog,
  MedicalRecord,
  Notification,
  Nurse,
  NurseRequest,
  NURSE_AVAILABILITY_STATUSES,
  NURSE_REQUEST_TYPES,
  Patient,
  PatientMedicalRecord,
  User,
} from "../models/index.js";
import { AppError } from "../middleware/index.js";
import { decryptPhi, encryptPhi } from "../helpers/phi-crypto.js";
import { hospitalClock, isPastSlot } from "../helpers/time.js";
import { allocateQueueToken, publishClinicQueueUpdate } from "./clinic-queue.js";
import { generateDoctorAvailabilityRange, canQueryModel, ensureMaterializedDayAvailability, shiftDateStr } from "./schedule-engine.js";
import { publishAppointmentUpdate, publishAvailabilityUpdate } from "./appointment-events.js";
import { getAllDevices, getDeviceReadings, getPatientProfile, listConsultationDrafts, listLabAnalyses } from "./mediflow-store.js";

const SYMPTOM_DEPARTMENT_RULES = [
  {
    departmentKeywords: ["cardio", "heart", "cardiac"],
    specialtyHints: ["Cardiology", "Cardiologist", "Interventional Cardiology"],
    keywords: ["chest pain", "palpitations", "heart", "arrhythmia", "hypertension", "blood pressure", "angina", "shortness of breath", "tachycardia", "bradycardia"],
    emergencyTriggers: ["chest pain", "crushing chest", "heart attack", "severe shortness of breath"],
  },
  {
    departmentKeywords: ["neuro", "brain", "nerve"],
    specialtyHints: ["Neurology", "Neurologist", "Neurosurgery"],
    keywords: ["headache", "migraine", "seizure", "dizziness", "vertigo", "numbness", "paralysis", "tremor", "stroke", "fainting", "memory loss"],
    emergencyTriggers: ["seizure", "stroke", "sudden weakness", "slurred speech", "unconscious"],
  },
  {
    departmentKeywords: ["derm", "skin"],
    specialtyHints: ["Dermatology", "Dermatologist"],
    keywords: ["rash", "itch", "itching", "eczema", "acne", "psoriasis", "skin", "hives", "lesion", "allergic rash"],
    emergencyTriggers: [],
  },
  {
    departmentKeywords: ["ortho", "bone", "joint", "spine"],
    specialtyHints: ["Orthopedics", "Orthopedic", "Orthopaedic"],
    keywords: ["fracture", "bone", "joint", "knee", "back pain", "sprain", "dislocation", "swelling joint", "arthritis", "shoulder pain"],
    emergencyTriggers: ["open fracture", "severe trauma", "unable to move limb"],
  },
  {
    departmentKeywords: ["pedia", "child", "neonat"],
    specialtyHints: ["Pediatrics", "Pediatrician", "Paediatrics"],
    keywords: ["child", "infant", "baby", "toddler", "pediatric", "vaccination", "newborn fever"],
    emergencyTriggers: ["infant unresponsive", "high fever infant"],
  },
  {
    departmentKeywords: ["pulmo", "respirat", "lung", "chest"],
    specialtyHints: ["Pulmonology", "Pulmonologist", "Respiratory"],
    keywords: ["asthma", "wheezing", "cough", "breathing", "bronchitis", "pneumonia", "spo2", "hypoxia", "copd"],
    emergencyTriggers: ["severe breathlessness", "hypoxia", "cannot breathe", "cyanosis"],
  },
  {
    departmentKeywords: ["gastro", "digest", "stomach"],
    specialtyHints: ["Gastroenterology", "Gastroenterologist"],
    keywords: ["stomach", "abdomen", "abdominal pain", "nausea", "vomiting", "diarrhea", "acid reflux", "ulcer", "jaundice", "liver"],
    emergencyTriggers: ["vomiting blood", "severe abdominal pain"],
  },
  {
    departmentKeywords: ["gyne", "obstet", "matern", "women"],
    specialtyHints: ["Gynecology", "Obstetrics", "OB-GYN"],
    keywords: ["pregnancy", "prenatal", "pelvic pain", "menstrual", "gynecology", "bleeding pregnancy"],
    emergencyTriggers: ["severe bleeding pregnancy", "eclampsia"],
  },
  {
    departmentKeywords: ["ent", "ear", "nose", "throat"],
    specialtyHints: ["ENT", "Otolaryngology"],
    keywords: ["ear pain", "sore throat", "sinus", "tonsils", "hearing loss", "nasal congestion", "epistaxis"],
    emergencyTriggers: ["airway obstruction"],
  },
  {
    departmentKeywords: ["ophthalm", "eye", "vision"],
    specialtyHints: ["Ophthalmology", "Ophthalmologist"],
    keywords: ["eye pain", "blurred vision", "vision loss", "red eye", "cataract", "glaucoma"],
    emergencyTriggers: ["sudden vision loss"],
  },
  {
    departmentKeywords: ["emergency", "trauma", "urgent", "critical"],
    specialtyHints: ["Emergency Medicine", "Trauma", "Critical Care"],
    keywords: ["unconscious", "trauma", "accident", "severe bleeding", "anaphylaxis", "poisoning", "collapse", "shock", "emergency"],
    emergencyTriggers: ["unconscious", "severe bleeding", "anaphylaxis", "collapse", "shock"],
  },
  {
    departmentKeywords: ["general", "internal", "medicine", "family"],
    specialtyHints: ["General Medicine", "Internal Medicine", "Family Medicine", "General Physician"],
    keywords: ["fever", "fatigue", "flu", "cold", "infection", "diabetes", "thyroid", "weakness", "body ache", "checkup"],
    emergencyTriggers: [],
  },
];

const DEFAULT_SLOTS = ["09:00", "09:30", "10:00", "10:30", "11:00", "11:30", "14:00", "14:30", "15:00", "16:00"];
const ACTIVE_BOOKING_STATUSES = ["pending", "confirmed", "checked-in", "in-consultation", "completed"];

let escalationInterval = null;
const escalationTimers = new Map();

function getEscalationTimeoutMs() {
  const configured = Number(process.env.NURSE_ESCALATION_TIMEOUT_MS);
  if (Number.isFinite(configured) && configured >= 500) return configured;
  return 30000;
}

function decryptLegacyMedicalRecordContent(content) {
  if (!content || typeof content !== "string") return "";
  if (content.startsWith("mfv1.")) return decryptPhi(content);
  if (!content.startsWith("v1.")) return content;
  try {
    const key = Buffer.from(process.env.MEDICAL_RECORD_ENCRYPTION_KEY || "", "base64");
    if (key.length !== 32) return "[Encrypted clinical record]";
    const [, iv, tag, data] = content.split(".");
    if (!iv || !tag || !data) return "[Encrypted clinical record]";
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64"));
    decipher.setAuthTag(Buffer.from(tag, "base64"));
    return Buffer.concat([decipher.update(Buffer.from(data, "base64")), decipher.final()]).toString("utf8");
  } catch {
    return "[Encrypted clinical record]";
  }
}

export function inferDepartmentFromSymptoms(symptomsText = "", departments = []) {
  const normalized = String(symptomsText || "").toLowerCase().trim();
  let bestRule = SYMPTOM_DEPARTMENT_RULES[SYMPTOM_DEPARTMENT_RULES.length - 1];
  let bestMatches = [];
  let emergencyFlag = false;

  for (const rule of SYMPTOM_DEPARTMENT_RULES) {
    const matched = rule.keywords.filter((kw) => normalized.includes(kw));
    const emergencyMatched = rule.emergencyTriggers.some((kw) => normalized.includes(kw));
    if (emergencyMatched) emergencyFlag = true;
    if (matched.length > bestMatches.length) {
      bestMatches = matched;
      bestRule = rule;
    }
  }

  let matchedDepartment = null;
  for (const dept of departments) {
    const hay = `${dept.name || ""} ${(dept.specialties || []).join(" ")} ${dept.description || ""}`.toLowerCase();
    if (
      bestRule.departmentKeywords.some((kw) => hay.includes(kw))
      || bestRule.specialtyHints.some((hint) => hay.includes(hint.toLowerCase()))
    ) {
      matchedDepartment = dept;
      break;
    }
  }
  if (!matchedDepartment && departments.length > 0) {
    matchedDepartment = departments.find((d) => /general|internal|medicine/i.test(`${d.name} ${(d.specialties || []).join(" ")}`))
      || departments[0];
  }

  const suggestedPriority = emergencyFlag ? "emergency" : (bestMatches.length >= 2 ? "urgent" : "normal");
  const primarySpecialty = bestRule.specialtyHints[0];

  return {
    recommendedDepartment: matchedDepartment
      ? {
        id: matchedDepartment._id?.toString?.() || matchedDepartment.id,
        name: matchedDepartment.name,
        specialties: matchedDepartment.specialties || [],
      }
      : { id: null, name: primarySpecialty, specialties: bestRule.specialtyHints },
    specialtyHints: bestRule.specialtyHints,
    matchedKeywords: bestMatches,
    suggestedPriority,
    rationale: bestMatches.length
      ? `Symptoms (${bestMatches.join(", ")}) align with ${matchedDepartment?.name || primarySpecialty}.`
      : `Routed to ${matchedDepartment?.name || primarySpecialty} for initial clinical assessment.`,
  };
}

export async function recommendDoctorsAndDepartment({
  hospitalId = null,
  symptoms = "",
  dateStr = null,
  preferredDepartmentId = null,
  priority = "normal",
}) {
  const deptFilter = { status: "active", isActive: true, ...(hospitalId ? { hospital: hospitalId } : {}) };
  const departments = await Department.find(deptFilter).select("name departmentCode specialties description hospital").lean();

  const inference = inferDepartmentFromSymptoms(symptoms, departments);
  const targetDeptId = preferredDepartmentId || inference.recommendedDepartment?.id || null;

  const hospital = hospitalId ? await Hospital.findById(hospitalId).select("name timeZone").lean() : null;
  const timeZone = hospital?.timeZone || "Asia/Kolkata";
  const effectiveDateStr = dateStr || hospitalClock(timeZone).date;
  const targetDateUtc = new Date(`${effectiveDateStr}T00:00:00.000Z`);

  const doctorFilter = {
    isActive: true,
    approvalStatus: { $ne: "rejected" },
    ...(hospitalId ? { hospital: hospitalId } : {}),
  };
  const doctors = await Doctor.find(doctorFilter)
    .populate("department", "name specialties")
    .populate("hospital", "name timeZone")
    .lean();

  const doctorIds = doctors.map((doc) => doc._id);
  const nextDayUtc = new Date(targetDateUtc.valueOf() + 86400000);
  const activeAppointments = doctorIds.length
    ? await Appointment.find({
      doctor: { $in: doctorIds },
      date: { $gte: targetDateUtc, $lt: nextDayUtc },
      status: { $in: ACTIVE_BOOKING_STATUSES },
    }).select("doctor slot priority status").lean()
    : [];

  const workloadByDoctor = new Map();
  const bookedSlotsByDoctor = new Map();
  for (const appt of activeAppointments) {
    const key = appt.doctor.toString();
    workloadByDoctor.set(key, (workloadByDoctor.get(key) || 0) + 1);
    if (!bookedSlotsByDoctor.has(key)) bookedSlotsByDoctor.set(key, new Set());
    bookedSlotsByDoctor.get(key).add(appt.slot);
  }

  const recommendations = [];
  for (const doctor of doctors) {
    const docId = doctor._id.toString();
    const docTz = doctor.hospital?.timeZone || timeZone;
    const workloadCount = workloadByDoctor.get(docId) || 0;
    const bookedSet = bookedSlotsByDoctor.get(docId) || new Set();

    let openSlots = [];
    let isBlocked = false;

    if (canQueryModel(DoctorSchedule, "find")) {
      const days = await generateDoctorAvailabilityRange({
        doctor,
        fromStr: effectiveDateStr,
        toStr: shiftDateStr(effectiveDateStr, 1),
        timeZone: docTz,
        includeEmptyDays: true,
      });
      const day = days.find((d) => d.date === effectiveDateStr);
      if (day) {
        isBlocked = Boolean(day.isBlocked);
        openSlots = (day.slots || [])
          .filter((s) => !s.isBooked && !bookedSet.has(s.startAt) && !isPastSlot(targetDateUtc, s.startAt, docTz))
          .map((s) => s.startAt);
      }
    }

    if (!isBlocked && openSlots.length === 0) {
      const availDoc = await DoctorAvailability.findOne({ doctor: doctor._id, date: targetDateUtc }).lean();
      if (availDoc?.isBlocked) {
        isBlocked = true;
      } else if (availDoc?.slots?.length) {
        openSlots = availDoc.slots
          .filter((s) => !s.isBooked && !bookedSet.has(s.startAt) && !isPastSlot(targetDateUtc, s.startAt, docTz))
          .map((s) => s.startAt);
      } else {
        openSlots = DEFAULT_SLOTS.filter((s) => !bookedSet.has(s) && !isPastSlot(targetDateUtc, s, docTz));
      }
    }

    const specialtyText = `${doctor.speciality || ""} ${(doctor.specialties || []).join(" ")} ${doctor.department?.name || ""}`.toLowerCase();
    const matchesTargetDept = targetDeptId && doctor.department?._id?.toString() === String(targetDeptId);
    const matchesSpecialtyHint = inference.specialtyHints.some((hint) => specialtyText.includes(hint.toLowerCase()));

    let score = 0;
    const reasons = [];
    if (matchesTargetDept) {
      score += 45;
      reasons.push("Matches recommended department");
    } else if (matchesSpecialtyHint) {
      score += 35;
      reasons.push("Specialty matches symptoms");
    }

    if (!isBlocked && openSlots.length > 0) {
      score += 25;
      reasons.push(`${openSlots.length} open slot${openSlots.length === 1 ? "" : "s"}`);
    } else if (isBlocked) {
      score -= 40;
      reasons.push("Unavailable on selected date");
    }

    const workloadScore = Math.max(0, 20 - workloadCount * 3);
    score += workloadScore;
    if (workloadCount <= 3) reasons.push(`Low current workload (${workloadCount})`);
    else reasons.push(`${workloadCount} scheduled today`);

    score += Math.round((Number(doctor.rating) || 4) * 2);

    if (priority === "emergency" || inference.suggestedPriority === "emergency") {
      if (!isBlocked && openSlots.length > 0) score += 15;
    }

    recommendations.push({
      doctorId: docId,
      name: doctor.name,
      speciality: doctor.speciality,
      department: doctor.department ? { id: doctor.department._id?.toString(), name: doctor.department.name } : null,
      hospital: doctor.hospital ? { id: doctor.hospital._id?.toString(), name: doctor.hospital.name } : null,
      experience: doctor.experience || "",
      rating: doctor.rating || 0,
      fees: doctor.consultationFee ?? doctor.fees ?? 0,
      averageConsultationMinutes: doctor.averageConsultationMinutes || 15,
      workloadCount,
      isBlocked,
      openSlots,
      nextAvailableSlot: openSlots[0] || null,
      score,
      matchReason: reasons.join(" · "),
      specialtyMatched: matchesTargetDept || matchesSpecialtyHint,
    });
  }

  recommendations.sort((a, b) => b.score - a.score || a.workloadCount - b.workloadCount);

  return {
    date: effectiveDateStr,
    ...inference,
    effectivePriority: priority !== "normal" ? priority : inference.suggestedPriority,
    recommendedDoctors: recommendations,
  };
}

export async function assignPatientToDoctor({
  actor,
  patientId = null,
  walkInPatient = null,
  doctorId,
  dateStr,
  slot,
  priority = "normal",
  symptoms = "",
  assignmentMode = "smart-recommended",
  io = null,
}) {
  const doctor = await Doctor.findOne({
    _id: doctorId,
    isActive: true,
    approvalStatus: { $ne: "rejected" },
  }).populate("hospital", "name timeZone");
  if (!doctor) throw new AppError(404, "Selected doctor was not found or is inactive.");

  if (["receptionist", "hospital_admin"].includes(actor.role) && actor.hospital) {
    if (doctor.hospital && doctor.hospital._id.toString() !== actor.hospital.toString()) {
      throw new AppError(403, "You can only assign patients to doctors in your assigned hospital.");
    }
  }

  const timeZone = doctor.hospital?.timeZone || "Asia/Kolkata";
  const effectiveDateStr = dateStr || hospitalClock(timeZone).date;
  const dateUtc = new Date(`${effectiveDateStr}T00:00:00.000Z`);

  let patient = null;
  if (patientId) {
    patient = await Patient.findById(patientId).populate("user", "name email phone");
    if (!patient) throw new AppError(404, "Patient profile was not found.");
  } else if (walkInPatient?.fullName && walkInPatient?.phone) {
    const existingPatient = await Patient.findOne({ phone: walkInPatient.phone.trim() }).populate("user", "name email phone");
    if (existingPatient) {
      patient = existingPatient;
    } else {
      const normalizedEmail = (walkInPatient.email || `walkin.${Date.now()}.${crypto.randomBytes(2).toString("hex")}@medibook.local`).toLowerCase();
      let user = await User.findOne({ email: normalizedEmail });
      if (!user) {
        user = await User.create({
          name: walkInPatient.fullName.trim(),
          email: normalizedEmail,
          phone: walkInPatient.phone.trim(),
          role: "patient",
          passwordHash: await bcrypt.hash(crypto.randomBytes(16).toString("hex"), 10),
        });
      }
      patient = await Patient.create({
        user: user._id,
        phone: walkInPatient.phone.trim(),
        age: walkInPatient.age || undefined,
        gender: walkInPatient.gender || "prefer-not-to-say",
        assignedDoctor: doctor._id,
      });
      patient = await Patient.findById(patient._id).populate("user", "name email phone");
    }
  } else {
    throw new AppError(400, "Select an existing patient or enter walk-in patient name and phone.");
  }

  const activeSlotKey = `${doctor._id.toString()}:${effectiveDateStr}:${slot}`;
  const conflict = await Appointment.exists({ activeSlotKey });
  if (conflict) {
    throw new AppError(409, "Double booking prevented: this doctor already has an appointment in that time slot.");
  }

  if (canQueryModel(DoctorSchedule, "find")) {
    const days = await generateDoctorAvailabilityRange({
      doctor,
      fromStr: effectiveDateStr,
      toStr: effectiveDateStr,
      timeZone,
      includeEmptyDays: true,
    });
    const generatedSlots = days[0]?.slots || [];
    if (generatedSlots.length > 0) {
      await ensureMaterializedDayAvailability({ doctorId: doctor._id, date: dateUtc, generatedSlots });
    }
  }

  const existingDayAvailability = await DoctorAvailability.findOne({ doctor: doctor._id, date: dateUtc });
  if (existingDayAvailability?.isBlocked) {
    throw new AppError(409, "Doctor availability is blocked for the selected date.");
  }

  const appointmentId = new Appointment()._id;
  let reservedAvailabilitySlot = false;
  if (existingDayAvailability) {
    const slotExists = existingDayAvailability.slots.some((s) => s.startAt === slot);
    if (slotExists) {
      const updatedAvail = await DoctorAvailability.findOneAndUpdate(
        { doctor: doctor._id, date: dateUtc, slots: { $elemMatch: { startAt: slot, isBooked: false } } },
        { $set: { "slots.$.isBooked": true, "slots.$.appointment": appointmentId } },
        { new: true },
      );
      if (!updatedAvail) {
        throw new AppError(409, "Double booking prevented: this slot has already been booked.");
      }
      reservedAvailabilitySlot = true;
    } else {
      await DoctorAvailability.updateOne(
        { _id: existingDayAvailability._id },
        { $push: { slots: { startAt: slot, isBooked: true, appointment: appointmentId } } },
      );
      reservedAvailabilitySlot = true;
    }
  } else {
    const initialSlots = [...new Set([...DEFAULT_SLOTS, slot])].sort().map((s) => ({
      startAt: s,
      isBooked: s === slot,
      appointment: s === slot ? appointmentId : null,
    }));
    await DoctorAvailability.create({ doctor: doctor._id, date: dateUtc, isBlocked: false, slots: initialSlots });
    reservedAvailabilitySlot = true;
  }

  const queueToken = await allocateQueueToken(doctor._id, dateUtc);
  const fullName = patient.user?.name || walkInPatient?.fullName || "Patient";
  const phone = patient.phone || patient.user?.phone || walkInPatient?.phone || "9999999999";
  const email = patient.user?.email || walkInPatient?.email || "patient@medibook.local";
  const effectivePriority = ["normal", "urgent", "emergency"].includes(priority) ? priority : "normal";
  const effectiveMode = effectivePriority === "emergency" ? "emergency" : assignmentMode;

  let appointment;
  try {
    appointment = await Appointment.create({
      _id: appointmentId,
      patient: patient._id,
      doctor: doctor._id,
      hospital: doctor.hospital?._id || doctor.hospital || actor.hospital,
      department: doctor.department,
      date: dateUtc,
      slot,
      status: effectivePriority === "emergency" ? "checked-in" : "confirmed",
      ...(effectivePriority === "emergency" ? { checkedInAt: new Date() } : {}),
      visitType: "in-person",
      reasonForVisit: symptoms || "Assigned at hospital desk",
      priority: effectivePriority,
      queueToken,
      patientDetails: {
        fullName,
        phone,
        email,
        age: patient.age || walkInPatient?.age || 30,
        whatsappConsent: false,
        addressType: "home",
        address: {
          houseNumber: patient.address?.line1 || "Hospital Intake",
          street: patient.address?.line2 || "Main Desk",
          locality: patient.address?.city || "Central",
          city: patient.address?.city || "Bengaluru",
          state: patient.address?.region || "Karnataka",
          postalCode: patient.address?.postalCode || "560001",
          country: patient.address?.country || "India",
        },
      },
      amount: doctor.consultationFee ?? doctor.fees ?? 0,
      paymentMethod: "cash-at-hospital",
      paymentStatus: "pending",
      activeSlotKey,
      assignedBy: actor._id,
      assignmentMode: effectiveMode,
      statusHistory: [{
        status: effectivePriority === "emergency" ? "checked-in" : "confirmed",
        action: "created",
        changedBy: actor._id,
        reason: `Assigned via ${effectiveMode}${symptoms ? `: ${symptoms.slice(0, 120)}` : ""}`,
      }],
    });
  } catch (error) {
    if (reservedAvailabilitySlot) {
      await DoctorAvailability.updateOne(
        { doctor: doctor._id, date: dateUtc, slots: { $elemMatch: { startAt: slot, appointment: appointmentId } } },
        { $set: { "slots.$.isBooked": false, "slots.$.appointment": null } },
      );
    }
    throw error;
  }

  await Patient.updateOne({ _id: patient._id }, { $set: { assignedDoctor: doctor._id } });

  await AuditLog.create({
    actor: actor._id,
    action: "appointment.assigned",
    resourceType: "Appointment",
    resourceId: appointment._id,
    metadata: {
      doctorId: doctor._id.toString(),
      patientId: patient._id.toString(),
      patientCode: patient.patientCode,
      priority: effectivePriority,
      assignmentMode: effectiveMode,
      slot,
      date: effectiveDateStr,
    },
  });

  if (doctor.user) {
    await Notification.create({
      user: doctor.user,
      type: "appointment",
      priority: effectivePriority,
      title: effectivePriority === "emergency" ? "Emergency patient assigned" : "New patient assigned",
      message: `${fullName} (${patient.patientCode || "Patient"}) assigned for ${effectiveDateStr} at ${slot}${symptoms ? ` · ${symptoms.slice(0, 120)}` : ""}.`,
      appointment: appointment._id,
    });
  }

  await publishAppointmentUpdate(appointment, {
    io,
    title: "Doctor assigned",
    message: `You have been assigned to ${doctor.name} on ${effectiveDateStr} at ${slot}.`,
    action: "assigned",
  });
  await publishAvailabilityUpdate(doctor._id, dateUtc, io);
  await publishClinicQueueUpdate(doctor._id, dateUtc, io, doctor.averageConsultationMinutes || 15, timeZone);

  if (io) {
    const payload = {
      appointmentId: appointment._id.toString(),
      doctorId: doctor._id.toString(),
      doctorName: doctor.name,
      patientId: patient._id.toString(),
      patientCode: patient.patientCode,
      patientName: fullName,
      date: effectiveDateStr,
      slot,
      priority: effectivePriority,
      queueToken,
    };
    if (doctor.user) io.to(doctor.user.toString()).emit("appointment:assigned", payload);
    if (doctor.hospital?._id) io.to(`hospital:${doctor.hospital._id.toString()}`).emit("appointment:assigned", payload);
    io.to("staff").emit("appointment:assigned", payload);
  }

  return {
    appointment: {
      id: appointment._id.toString(),
      date: effectiveDateStr,
      slot,
      status: appointment.status,
      priority: appointment.priority,
      queueToken,
      assignmentMode: appointment.assignmentMode,
      reasonForVisit: appointment.reasonForVisit,
      patient: { id: patient._id.toString(), patientCode: patient.patientCode, name: fullName, phone },
      doctor: { id: doctor._id.toString(), name: doctor.name, speciality: doctor.speciality },
    },
  };
}

export async function verifyDoctorPatientAccess({ doctor, patientId }) {
  const patient = await Patient.findById(patientId)
    .select("+medicalHistory")
    .populate("user", "name email phone");
  if (!patient) throw new AppError(404, "Patient profile was not found.");

  const hasAssignedFlag = patient.assignedDoctor && patient.assignedDoctor.toString() === doctor._id.toString();
  const hasAppointment = await Appointment.exists({ doctor: doctor._id, patient: patient._id });

  if (!hasAssignedFlag && !hasAppointment) {
    throw new AppError(403, "Access denied: only assigned doctors can view or update this patient's medical records.");
  }
  return patient;
}

export async function listDoctorAssignedPatients({ doctor }) {
  const appointments = await Appointment.find({ doctor: doctor._id })
    .sort({ date: -1, slot: -1 })
    .select("patient date slot status priority reasonForVisit queueToken")
    .lean();

  const patientMap = new Map();
  for (const appt of appointments) {
    const pId = appt.patient?.toString();
    if (!pId) continue;
    if (!patientMap.has(pId)) {
      patientMap.set(pId, {
        patientId: pId,
        visits: 0,
        lastVisit: appt.date,
        latestSlot: appt.slot,
        latestStatus: appt.status,
        latestPriority: appt.priority || "normal",
        latestComplaint: appt.reasonForVisit || "",
        latestAppointmentId: appt._id.toString(),
      });
    }
    patientMap.get(pId).visits += 1;
  }

  const directlyAssigned = await Patient.find({ assignedDoctor: doctor._id }).select("_id").lean();
  for (const p of directlyAssigned) {
    const pId = p._id.toString();
    if (!patientMap.has(pId)) {
      patientMap.set(pId, {
        patientId: pId,
        visits: 0,
        lastVisit: null,
        latestSlot: "",
        latestStatus: "assigned",
        latestPriority: "normal",
        latestComplaint: "",
        latestAppointmentId: null,
      });
    }
  }

  const ids = [...patientMap.keys()];
  if (!ids.length) return [];

  const patients = await Patient.find({ _id: { $in: ids } })
    .populate("user", "name email phone")
    .lean();

  return patients.map((p) => {
    const meta = patientMap.get(p._id.toString()) || {};
    return {
      id: p._id.toString(),
      patientCode: p.patientCode || `MB-P-${p._id.toString().slice(-6).toUpperCase()}`,
      name: p.user?.name || "Patient",
      email: p.user?.email || "",
      phone: p.phone || p.user?.phone || "",
      age: p.age ?? null,
      gender: p.gender || "",
      bloodGroup: p.bloodGroup || "",
      allergies: p.allergies || [],
      chronicConditions: p.chronicConditions || [],
      ...meta,
    };
  });
}

export async function getFullPatientChart({ doctor, user, patientId }) {
  const patient = await verifyDoctorPatientAccess({ doctor, patientId });
  const patientCode = patient.patientCode || `MB-P-${patient._id.toString().slice(-6).toUpperCase()}`;
  const patientName = patient.user?.name || "Patient";

  const [appointments, structuredRecords, legacyRecords, storeDrafts, storeLabReports] = await Promise.all([
    Appointment.find({ patient: patient._id, doctor: doctor._id })
      .sort({ date: -1, createdAt: -1 })
      .populate("department", "name")
      .populate("hospital", "name")
      .limit(25)
      .lean(),
    PatientMedicalRecord.find({ patient: patient._id })
      .select("+medicalHistoryEncrypted +consultationNotesEncrypted")
      .populate("doctor", "name speciality")
      .sort({ createdAt: -1 })
      .limit(30)
      .lean(),
    MedicalRecord.find({
      patient: patient._id,
      $or: [{ doctor: doctor._id }, { sharedWith: doctor._id }],
    })
      .select("+content")
      .populate("doctor", "name speciality")
      .sort({ recordDate: -1, createdAt: -1 })
      .limit(40)
      .lean(),
    ConsultationDraft.find({ patientCode }).sort({ createdAt: -1 }).limit(15).lean().catch(() => []),
    LabReportAnalysis.find({ patientCode }).sort({ createdAt: -1 }).limit(15).lean().catch(() => []),
  ]);

  const devices = getAllDevices();
  const matchedDevice = devices.find(
    (d) => (d.patientCode && d.patientCode.toUpperCase() === patientCode.toUpperCase())
      || (d.patientName && d.patientName.toLowerCase() === patientName.toLowerCase()),
  ) || devices[0] || null;
  const iotReadings = matchedDevice ? getDeviceReadings(matchedDevice.deviceId, 8) : [];

  const memDrafts = listConsultationDrafts(patientCode);
  const memLabs = listLabAnalyses(patientCode);
  const memProfile = getPatientProfile(patientCode);

  const decryptedStructured = structuredRecords.map((rec) => ({
    id: rec._id.toString(),
    chiefComplaint: rec.chiefComplaint || "",
    symptoms: rec.symptoms || [],
    allergies: rec.allergies || [],
    medicalHistory: rec.medicalHistoryEncrypted ? decryptPhi(rec.medicalHistoryEncrypted) : "",
    vitalsSnapshot: rec.vitalsSnapshot || null,
    diagnosis: rec.diagnosis || "",
    prescriptions: rec.prescriptions || [],
    labReports: rec.labReports || [],
    consultationNotes: rec.consultationNotesEncrypted ? decryptPhi(rec.consultationNotesEncrypted) : "",
    doctorName: rec.doctor?.name || doctor.name,
    createdAt: rec.createdAt,
  }));

  const decodedLegacy = legacyRecords.map((rec) => ({
    id: rec._id.toString(),
    recordType: rec.recordType,
    category: rec.category || rec.recordType,
    title: rec.title,
    content: decryptLegacyMedicalRecordContent(rec.content),
    doctorName: rec.doctor?.name || "Clinician",
    recordDate: rec.recordDate || rec.createdAt,
  }));

  const allergiesSet = new Set([
    ...(patient.allergies || []),
    ...decryptedStructured.flatMap((r) => r.allergies || []),
    ...decodedLegacy.filter((r) => r.recordType === "allergy").map((r) => r.title),
  ]);

  const symptomsList = [...new Set([
    ...appointments.map((a) => a.reasonForVisit).filter(Boolean),
    ...decryptedStructured.flatMap((r) => r.symptoms || []),
    ...decryptedStructured.map((r) => r.chiefComplaint).filter(Boolean),
  ])];

  const prescriptions = [
    ...decryptedStructured.flatMap((r) => (r.prescriptions || []).map((p) => ({
      ...p,
      diagnosis: r.diagnosis,
      prescribedBy: r.doctorName,
      date: r.createdAt,
    }))),
    ...decodedLegacy
      .filter((r) => r.recordType === "prescription")
      .map((r) => ({
        medicine: r.title,
        instructions: r.content,
        prescribedBy: r.doctorName,
        date: r.recordDate,
      })),
    ...([...storeDrafts, ...memDrafts]
      .filter((d) => d.reviewStatus === "approved" && d.prescriptionDraft?.length)
      .flatMap((d) => d.prescriptionDraft.map((p) => ({
        ...p,
        diagnosis: d.diagnosisDraft,
        prescribedBy: d.doctorName || doctor.name,
        date: d.approvedAt || d.createdAt,
      })))),
  ];

  const labReports = [
    ...decryptedStructured.flatMap((r) => (r.labReports || []).map((l) => ({ ...l, source: "Chart" }))),
    ...decodedLegacy
      .filter((r) => ["lab-result", "scan-report"].includes(r.recordType) || ["lab-result", "scan-report"].includes(r.category))
      .map((r) => ({ title: r.title, summary: r.content, status: r.category, reportedAt: r.recordDate, source: "Record" })),
    ...[...storeLabReports, ...memLabs].map((l) => ({
      title: l.reportTitle,
      summary: l.plainLanguageSummary,
      status: l.outOfRangeCount > 0 ? `${l.outOfRangeCount} out of range` : "normal",
      reportedAt: l.createdAt,
      source: "AI Lab Assistant",
    })),
  ];

  await Promise.all([
    AuditLog.create({
      actor: user._id,
      action: "medical_record.viewed",
      resourceType: "PatientMedicalRecord",
      resourceId: patient._id,
      metadata: { doctorId: doctor._id.toString(), patientCode },
    }),
    MedicalAccessLog.create({
      actor: user._id,
      actorRole: user.role,
      patient: patient._id,
      action: "viewed",
      resultCount: structuredRecords.length + legacyRecords.length,
    }),
  ]);

  return {
    patient: {
      id: patient._id.toString(),
      patientCode,
      name: patientName,
      email: patient.user?.email || "",
      phone: patient.phone || patient.user?.phone || "",
      age: patient.age ?? null,
      gender: patient.gender || "",
      bloodGroup: patient.bloodGroup || "Not recorded",
      address: patient.address || {},
      emergencyContact: patient.emergencyContact || {},
      chronicConditions: patient.chronicConditions || memProfile?.conditions || [],
    },
    symptomsAndComplaints: symptomsList,
    medicalHistory: [
      patient.medicalHistory || "",
      ...decryptedStructured.map((r) => r.medicalHistory).filter(Boolean),
    ].filter(Boolean).join("\n\n") || "No prior medical history recorded.",
    allergies: [...allergiesSet],
    previousPrescriptions: prescriptions,
    labReports,
    iotSensorReadings: {
      device: matchedDevice
        ? {
          deviceId: matchedDevice.deviceId,
          label: matchedDevice.label,
          bedNumber: matchedDevice.bedNumber,
          ward: matchedDevice.ward,
          status: matchedDevice.status,
          lastSeenAt: matchedDevice.lastSeenAt,
          dataSource: matchedDevice.dataSource,
        }
        : null,
      latest: iotReadings[iotReadings.length - 1] || null,
      history: iotReadings,
    },
    previousConsultations: appointments.map((a) => ({
      id: a._id.toString(),
      date: a.date,
      slot: a.slot,
      status: a.status,
      priority: a.priority || "normal",
      reasonForVisit: a.reasonForVisit || "",
      department: a.department?.name || doctor.speciality,
      hospital: a.hospital?.name || "",
      queueToken: a.queueToken ?? null,
    })),
    structuredNotes: decryptedStructured,
  };
}

export async function saveStructuredPatientRecord({ doctor, user, patientId, payload }) {
  const patient = await verifyDoctorPatientAccess({ doctor, patientId });
  const patientCode = patient.patientCode || `MB-P-${patient._id.toString().slice(-6).toUpperCase()}`;

  const created = await PatientMedicalRecord.create({
    patient: patient._id,
    patientCode,
    doctor: doctor._id,
    appointment: payload.appointmentId || null,
    chiefComplaint: payload.chiefComplaint || "",
    symptoms: payload.symptoms || [],
    allergies: payload.allergies || [],
    medicalHistoryEncrypted: payload.medicalHistory ? encryptPhi(payload.medicalHistory) : "",
    vitalsSnapshot: payload.vitalsSnapshot || undefined,
    diagnosis: payload.diagnosis || "",
    prescriptions: payload.prescriptions || [],
    labReports: payload.labReports || [],
    consultationNotesEncrypted: payload.consultationNotes ? encryptPhi(payload.consultationNotes) : "",
    recordedBy: user._id,
    updatedBy: user._id,
  });

  const patientUpdate = {};
  if (payload.allergies?.length) {
    patientUpdate.$addToSet = { ...(patientUpdate.$addToSet || {}), allergies: { $each: payload.allergies } };
  }
  if (payload.chronicConditions?.length) {
    patientUpdate.$addToSet = { ...(patientUpdate.$addToSet || {}), chronicConditions: { $each: payload.chronicConditions } };
  }
  if (payload.bloodGroup || payload.medicalHistory) {
    patientUpdate.$set = {
      ...(payload.bloodGroup ? { bloodGroup: payload.bloodGroup } : {}),
      ...(payload.medicalHistory ? { medicalHistory: payload.medicalHistory } : {}),
    };
  }
  if (Object.keys(patientUpdate).length > 0) {
    await Patient.updateOne({ _id: patient._id }, patientUpdate);
  }

  await Promise.all([
    AuditLog.create({
      actor: user._id,
      action: "medical_record.updated",
      resourceType: "PatientMedicalRecord",
      resourceId: created._id,
      metadata: { doctorId: doctor._id.toString(), patientId: patient._id.toString(), patientCode },
    }),
    MedicalAccessLog.create({
      actor: user._id,
      actorRole: user.role,
      patient: patient._id,
      record: created._id,
      action: "uploaded",
    }),
  ]);

  return {
    id: created._id.toString(),
    patientCode,
    chiefComplaint: created.chiefComplaint,
    diagnosis: created.diagnosis,
    createdAt: created.createdAt,
  };
}

function serializeNurseRequest(doc) {
  return {
    id: doc._id.toString(),
    hospitalId: doc.hospital?.toString?.() || null,
    doctorId: doc.doctor?.toString?.() || null,
    doctorName: doc.doctorName,
    patientId: doc.patient?.toString?.() || null,
    patientCode: doc.patientCode,
    patientName: doc.patientName,
    appointmentId: doc.appointment?.toString?.() || null,
    roomNumber: doc.roomNumber,
    requestType: doc.requestType,
    priority: doc.priority,
    notes: doc.notes || "",
    status: doc.status,
    acceptedByName: doc.acceptedByName || "",
    acceptedAt: doc.acceptedAt || null,
    completedByName: doc.completedByName || "",
    completedAt: doc.completedAt || null,
    completionNote: doc.completionNote || "",
    escalated: Boolean(doc.escalated),
    escalatedAt: doc.escalatedAt || null,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

async function resolveEscalationTargets(hospitalId) {
  const adminUsers = await User.find({
    isActive: true,
    $or: [
      { role: "hospital_admin", ...(hospitalId ? { hospital: hospitalId } : {}) },
      { role: { $in: ["staff_admin", "admin", "super_admin"] } },
    ],
  }).select("_id").limit(15).lean();
  return adminUsers.map((u) => u._id);
}

export async function escalateNurseRequest(requestId, io = null) {
  const existing = await NurseRequest.findById(requestId);
  if (!existing || existing.status !== "pending" || existing.escalated) return null;

  const targetUserIds = await resolveEscalationTargets(existing.hospital);
  const updated = await NurseRequest.findOneAndUpdate(
    { _id: existing._id, status: "pending", escalated: false },
    {
      $set: {
        escalated: true,
        escalatedAt: new Date(),
        escalatedTo: targetUserIds,
      },
    },
    { new: true },
  );
  if (!updated) return null;

  if (targetUserIds.length) {
    await Notification.insertMany(targetUserIds.map((userId) => ({
      user: userId,
      type: "escalation",
      priority: "emergency",
      title: `ESCALATED: ${updated.requestType}`,
      message: `Unacknowledged emergency request from ${updated.doctorName} for patient ${updated.patientCode} in Room ${updated.roomNumber}.`,
      nurseRequest: updated._id,
    })));
  }

  await AuditLog.create({
    actor: updated.doctorUser,
    action: "nurse_request.escalated",
    resourceType: "NurseRequest",
    resourceId: updated._id,
    metadata: {
      roomNumber: updated.roomNumber,
      patientCode: updated.patientCode,
      escalatedToCount: targetUserIds.length,
    },
  });

  const serialized = serializeNurseRequest(updated);
  if (io) {
    if (updated.hospital) {
      io.to(`hospital:${updated.hospital.toString()}:escalation`).emit("nurse:request:escalated", { request: serialized });
      io.to(`hospital:${updated.hospital.toString()}:nurses`).emit("nurse:request:escalated", { request: serialized });
    }
    io.to("escalation").emit("nurse:request:escalated", { request: serialized });
    io.to("nurses").emit("nurse:request:escalated", { request: serialized });
    io.to("staff").emit("nurse:request:escalated", { request: serialized });
    io.to(updated.doctorUser.toString()).emit("nurse:request:escalated", { request: serialized });
    for (const userId of targetUserIds) {
      io.to(userId.toString()).emit("appointment:update", { nurseRequestId: serialized.id, escalated: true });
    }
  }
  return serialized;
}

export async function createNurseRequest({ doctor, user, payload, io = null }) {
  if (!NURSE_REQUEST_TYPES.includes(payload.requestType)) {
    throw new AppError(400, "Choose a valid nurse assistance request type.");
  }

  let patient = null;
  if (payload.patientId) {
    patient = await Patient.findById(payload.patientId).populate("user", "name");
  } else if (payload.patientCode) {
    patient = await Patient.findOne({ patientCode: payload.patientCode.toUpperCase() }).populate("user", "name");
  }

  const patientCode = (payload.patientCode || patient?.patientCode || (patient ? `MB-P-${patient._id.toString().slice(-6).toUpperCase()}` : "")).toUpperCase();
  if (!patientCode) {
    throw new AppError(400, "A patient ID or patient code is required.");
  }

  const patientName = payload.patientName || patient?.user?.name || "Patient";
  const priority = payload.requestType === "Emergency Assistance" ? "emergency" : (payload.priority || "normal");
  const activeRequestKey = `${doctor._id.toString()}:${patientCode}:${payload.requestType}`;

  const duplicate = await NurseRequest.exists({
    $or: [
      { activeRequestKey },
      { doctor: doctor._id, patientCode, requestType: payload.requestType, status: { $in: ["pending", "accepted"] } },
    ],
  });
  if (duplicate) {
    throw new AppError(409, `An active "${payload.requestType}" request for patient ${patientCode} is already pending or in progress.`);
  }

  const hospitalId = doctor.hospital?._id || doctor.hospital || user.hospital || null;
  const created = await NurseRequest.create({
    hospital: hospitalId,
    department: doctor.department || null,
    doctor: doctor._id,
    doctorUser: user._id,
    doctorName: doctor.name || user.name || "Doctor",
    patient: patient?._id || null,
    patientCode,
    patientName,
    appointment: payload.appointmentId || null,
    roomNumber: payload.roomNumber.trim(),
    requestType: payload.requestType,
    priority,
    notes: payload.notes || "",
    status: "pending",
    activeRequestKey,
  });

  const nurseFilter = {
    role: "nurse",
    isActive: true,
    ...(hospitalId ? { hospital: hospitalId } : {}),
  };
  const nurseUsers = await User.find(nurseFilter).select("_id").limit(30).lean();
  if (nurseUsers.length) {
    await Notification.insertMany(nurseUsers.map((n) => ({
      user: n._id,
      type: "nurse_request",
      priority,
      title: `${priority === "emergency" ? "EMERGENCY · " : ""}${payload.requestType}`,
      message: `${created.doctorName} requests ${payload.requestType} for ${patientCode} in Room ${created.roomNumber}.`,
      nurseRequest: created._id,
    })));
  }

  await AuditLog.create({
    actor: user._id,
    action: "nurse_request.created",
    resourceType: "NurseRequest",
    resourceId: created._id,
    metadata: {
      doctorId: doctor._id.toString(),
      patientCode,
      roomNumber: created.roomNumber,
      requestType: created.requestType,
      priority,
    },
  });

  const serialized = serializeNurseRequest(created);
  if (io) {
    if (hospitalId) {
      io.to(`hospital:${hospitalId.toString()}:nurses`).emit("nurse:request:created", { request: serialized });
      io.to(`hospital:${hospitalId.toString()}`).emit("nurse:request:created", { request: serialized });
    }
    io.to("nurses").emit("nurse:request:created", { request: serialized });
    io.to("staff").emit("nurse:request:created", { request: serialized });
    for (const n of nurseUsers) {
      io.to(n._id.toString()).emit("appointment:update", { nurseRequestId: serialized.id });
    }
  }

  if (priority === "emergency") {
    const timeoutMs = getEscalationTimeoutMs();
    const timer = setTimeout(() => {
      escalationTimers.delete(serialized.id);
      void escalateNurseRequest(serialized.id, io).catch(() => {});
    }, timeoutMs);
    if (typeof timer.unref === "function") timer.unref();
    escalationTimers.set(serialized.id, timer);
  }

  return serialized;
}

export async function acceptNurseRequest({ requestId, user, io = null }) {
  const existing = await NurseRequest.findById(requestId);
  if (!existing) throw new AppError(404, "Nurse assistance request was not found.");
  if (existing.hospital && user.hospital && existing.hospital.toString() !== user.hospital.toString() && !["admin", "super_admin"].includes(user.role)) {
    throw new AppError(403, "You can only accept assistance requests at your assigned hospital.");
  }
  if (existing.status !== "pending") {
    throw new AppError(409, `This request has already been ${existing.status}.`);
  }

  const updated = await NurseRequest.findOneAndUpdate(
    { _id: existing._id, status: "pending" },
    {
      $set: {
        status: "accepted",
        acceptedBy: user._id,
        acceptedByName: user.name || "Nurse",
        acceptedAt: new Date(),
      },
    },
    { new: true },
  );
  if (!updated) throw new AppError(409, "Another nurse just accepted this request.");

  const pendingTimer = escalationTimers.get(updated._id.toString());
  if (pendingTimer) {
    clearTimeout(pendingTimer);
    escalationTimers.delete(updated._id.toString());
  }

  if (user.role === "nurse") {
    await Nurse.updateOne({ user: user._id }, { $set: { availabilityStatus: "busy" } });
  }

  await Notification.create({
    user: updated.doctorUser,
    type: "nurse_request",
    priority: updated.priority,
    title: "Nurse request accepted",
    message: `${updated.acceptedByName} accepted ${updated.requestType} for ${updated.patientCode} (Room ${updated.roomNumber}).`,
    nurseRequest: updated._id,
  });

  await AuditLog.create({
    actor: user._id,
    action: "nurse_request.accepted",
    resourceType: "NurseRequest",
    resourceId: updated._id,
    metadata: { patientCode: updated.patientCode, roomNumber: updated.roomNumber },
  });

  const serialized = serializeNurseRequest(updated);
  if (io) {
    if (updated.hospital) {
      io.to(`hospital:${updated.hospital.toString()}:nurses`).emit("nurse:request:updated", { request: serialized });
      io.to(`hospital:${updated.hospital.toString()}`).emit("nurse:request:updated", { request: serialized });
    }
    io.to("nurses").emit("nurse:request:updated", { request: serialized });
    io.to("staff").emit("nurse:request:updated", { request: serialized });
    io.to(updated.doctorUser.toString()).emit("nurse:request:updated", { request: serialized });
    io.to(updated.doctorUser.toString()).emit("appointment:update", { nurseRequestId: serialized.id });
  }
  return serialized;
}

export async function completeNurseRequest({ requestId, user, completionNote = "", io = null }) {
  const existing = await NurseRequest.findById(requestId);
  if (!existing) throw new AppError(404, "Nurse assistance request was not found.");
  if (existing.hospital && user.hospital && existing.hospital.toString() !== user.hospital.toString() && !["admin", "super_admin"].includes(user.role)) {
    throw new AppError(403, "You can only complete assistance requests at your assigned hospital.");
  }
  if (!["pending", "accepted"].includes(existing.status)) {
    throw new AppError(409, `Cannot complete a request that is ${existing.status}.`);
  }

  const updated = await NurseRequest.findOneAndUpdate(
    { _id: existing._id, status: { $in: ["pending", "accepted"] } },
    {
      $set: {
        status: "completed",
        completedBy: user._id,
        completedByName: user.name || "Nurse",
        completedAt: new Date(),
        completionNote: completionNote.trim(),
        ...(existing.acceptedBy ? {} : { acceptedBy: user._id, acceptedByName: user.name || "Nurse", acceptedAt: new Date() }),
      },
      $unset: { activeRequestKey: 1 },
    },
    { new: true },
  );
  if (!updated) throw new AppError(409, "Request state changed. Refresh and try again.");

  const pendingTimer = escalationTimers.get(updated._id.toString());
  if (pendingTimer) {
    clearTimeout(pendingTimer);
    escalationTimers.delete(updated._id.toString());
  }

  if (user.role === "nurse") {
    const remainingAccepted = await NurseRequest.exists({ acceptedBy: user._id, status: "accepted" });
    if (!remainingAccepted) {
      await Nurse.updateOne({ user: user._id }, { $set: { availabilityStatus: "available" } });
    }
  }

  await Notification.create({
    user: updated.doctorUser,
    type: "nurse_request",
    priority: "normal",
    title: "Nurse assistance completed",
    message: `${updated.completedByName} completed ${updated.requestType} for ${updated.patientCode} (Room ${updated.roomNumber}).`,
    nurseRequest: updated._id,
  });

  await AuditLog.create({
    actor: user._id,
    action: "nurse_request.completed",
    resourceType: "NurseRequest",
    resourceId: updated._id,
    metadata: { patientCode: updated.patientCode, roomNumber: updated.roomNumber, completionNote },
  });

  const serialized = serializeNurseRequest(updated);
  if (io) {
    if (updated.hospital) {
      io.to(`hospital:${updated.hospital.toString()}:nurses`).emit("nurse:request:updated", { request: serialized });
      io.to(`hospital:${updated.hospital.toString()}`).emit("nurse:request:updated", { request: serialized });
    }
    io.to("nurses").emit("nurse:request:updated", { request: serialized });
    io.to("staff").emit("nurse:request:updated", { request: serialized });
    io.to(updated.doctorUser.toString()).emit("nurse:request:updated", { request: serialized });
    io.to(updated.doctorUser.toString()).emit("appointment:update", { nurseRequestId: serialized.id });
  }
  return serialized;
}

export async function listNurseRequests({ user, status = "all" }) {
  const filter = {};
  if (user.role === "doctor") {
    const doctor = await Doctor.findOne({ user: user._id }).select("_id");
    if (!doctor) return [];
    filter.doctor = doctor._id;
  } else if (["nurse", "hospital_admin"].includes(user.role) && user.hospital) {
    filter.hospital = user.hospital;
  }

  if (status && status !== "all") {
    filter.status = status === "active" ? { $in: ["pending", "accepted"] } : status;
  }

  const rows = await NurseRequest.find(filter)
    .sort({ status: 1, escalated: -1, createdAt: -1 })
    .limit(80)
    .lean();
  const priorityWeight = { emergency: 0, urgent: 1, normal: 2 };
  rows.sort((a, b) => {
    const aActive = ["pending", "accepted"].includes(a.status) ? 0 : 1;
    const bActive = ["pending", "accepted"].includes(b.status) ? 0 : 1;
    if (aActive !== bActive) return aActive - bActive;
    const pDiff = (priorityWeight[a.priority] ?? 2) - (priorityWeight[b.priority] ?? 2);
    if (pDiff !== 0) return pDiff;
    return new Date(b.createdAt).valueOf() - new Date(a.createdAt).valueOf();
  });
  return rows.map(serializeNurseRequest);
}

export async function listHospitalNurses({ hospitalId = null }) {
  const userFilter = { role: "nurse", isActive: true, ...(hospitalId ? { hospital: hospitalId } : {}) };
  const [users, nurseProfiles] = await Promise.all([
    User.find(userFilter).select("name email phone hospital").lean(),
    Nurse.find({ isActive: true, ...(hospitalId ? { hospital: hospitalId } : {}) }).lean(),
  ]);
  const byUserId = new Map(nurseProfiles.map((n) => [n.user.toString(), n]));
  return users.map((u) => {
    const profile = byUserId.get(u._id.toString());
    return {
      id: profile?._id?.toString() || u._id.toString(),
      userId: u._id.toString(),
      name: u.name,
      email: u.email,
      phone: profile?.phone || u.phone || "",
      ward: profile?.ward || "General Ward",
      shift: profile?.shift || "Day Shift",
      availabilityStatus: NURSE_AVAILABILITY_STATUSES.includes(profile?.availabilityStatus)
        ? profile.availabilityStatus
        : "available",
    };
  });
}

export function startEscalationWatchdog(io) {
  if (escalationInterval) return;
  escalationInterval = setInterval(async () => {
    try {
      const cutoff = new Date(Date.now() - getEscalationTimeoutMs());
      const overdue = await NurseRequest.find({
        status: "pending",
        priority: "emergency",
        escalated: false,
        createdAt: { $lte: cutoff },
      }).select("_id").limit(20).lean();

      for (const reqDoc of overdue) {
        await escalateNurseRequest(reqDoc._id.toString(), io);
      }
    } catch {
      // Non-fatal background sweep
    }
  }, 10000);
  if (typeof escalationInterval.unref === "function") escalationInterval.unref();
}

export function stopEscalationWatchdog() {
  if (escalationInterval) {
    clearInterval(escalationInterval);
    escalationInterval = null;
  }
  for (const timer of escalationTimers.values()) {
    clearTimeout(timer);
  }
  escalationTimers.clear();
}

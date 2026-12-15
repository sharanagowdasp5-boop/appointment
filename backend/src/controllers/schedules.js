import {
  Appointment,
  AuditLog,
  Department,
  Doctor,
  DoctorAvailability,
  DoctorLeave,
  DoctorSchedule,
  Hospital,
  HospitalHoliday,
  Notification,
} from "../models/index.js";
import { AppError, objectId } from "../middleware/index.js";
import { assignedHospitalId, isPlatformAdminRole } from "../helpers/role-access.js";
import { hospitalClock } from "../helpers/time.js";
import { publishAvailabilityUpdate } from "../services/appointment-events.js";
import {
  atMidnightUtc,
  dateRangesOverlap,
  detectScheduleOverlaps,
  doesHolidayCoverDate,
  doesLeaveCoverDate,
  enumerateDates,
  findHospitalScheduleConflicts,
  generateDoctorAvailabilityRange,
  shiftDateStr,
  syncAvailabilityForLeaveOrHoliday,
  toDateStr,
} from "../services/schedule-engine.js";

const approvedDoctorFilter = {
  isActive: true,
  $or: [{ approvalStatus: "approved" }, { approvalStatus: { $exists: false } }],
};

async function resolveDoctorProfile(user) {
  const doctor = await Doctor.findOne({ user: user._id }).populate("hospital", "name timeZone");
  if (!doctor) throw new AppError(404, "Doctor profile was not found.");
  return doctor;
}

function resolveScopedHospitalId(user, requestedHospitalId) {
  if (isPlatformAdminRole(user.role)) {
    return requestedHospitalId || null;
  }
  if (user.role === "hospital_admin") {
    const hospitalId = assignedHospitalId(user);
    if (!hospitalId) throw new AppError(403, "Your administrator account is not assigned to a hospital.");
    if (requestedHospitalId && requestedHospitalId !== hospitalId) {
      throw new AppError(403, "You can only access schedules for your assigned hospital.");
    }
    return hospitalId;
  }
  throw new AppError(403, "You do not have permission to access hospital schedule management.");
}

async function resolveScope(request, { requestedHospitalId, requestedDoctorId, requestedDepartmentId } = {}) {
  const { user } = request;
  if (user.role === "doctor") {
    const doctor = await resolveDoctorProfile(user);
    if (requestedDoctorId && requestedDoctorId !== doctor._id.toString()) {
      throw new AppError(403, "Doctors can only view their own schedule records.");
    }
    return {
      role: "doctor",
      hospitalId: doctor.hospital?._id?.toString?.() || doctor.hospital?.toString?.() || null,
      doctorId: doctor._id.toString(),
      departmentId: requestedDepartmentId || null,
      doctor,
    };
  }
  const hospitalId = resolveScopedHospitalId(user, requestedHospitalId);
  return {
    role: user.role,
    hospitalId,
    doctorId: requestedDoctorId || null,
    departmentId: requestedDepartmentId || null,
    doctor: null,
  };
}

function getWeekBounds(dateStr) {
  const date = atMidnightUtc(dateStr);
  const utcDay = date.getUTCDay(); // 0=Sun..6=Sat
  const offsetToMonday = (utcDay + 6) % 7;
  const fromStr = shiftDateStr(dateStr, -offsetToMonday);
  const toStr = shiftDateStr(fromStr, 6);
  return { fromStr, toStr };
}

function getMonthBounds(dateStr) {
  const [year, month] = dateStr.split("-").map(Number);
  const fromDate = new Date(Date.UTC(year, month - 1, 1));
  const toDate = new Date(Date.UTC(year, month, 0));
  return {
    fromStr: fromDate.toISOString().slice(0, 10),
    toStr: toDate.toISOString().slice(0, 10),
  };
}

export async function getBookingOptions(request, response) {
  const { hospitalId, departmentId } = request.query;
  if (hospitalId && !objectId.safeParse(hospitalId).success) {
    throw new AppError(400, "A valid hospital ID is required.");
  }
  if (departmentId && !objectId.safeParse(departmentId).success) {
    throw new AppError(400, "A valid department ID is required.");
  }

  const hospitals = await Hospital.find({
    isActive: true,
    $or: [{ verificationStatus: "approved" }, { verificationStatus: { $exists: false } }],
  })
    .select("name shortName hospitalType address.city address.state timeZone workingHours workingHoursSchedule")
    .sort({ name: 1 })
    .lean();

  const departmentFilter = {
    isActive: true,
    status: { $ne: "inactive" },
    ...(hospitalId ? { hospital: hospitalId } : {}),
  };
  const departments = await Department.find(departmentFilter)
    .select("name hospital specialties description")
    .sort({ name: 1 })
    .lean();

  const doctorFilter = {
    ...approvedDoctorFilter,
    ...(hospitalId ? { hospital: hospitalId } : {}),
    ...(departmentId ? { department: departmentId } : {}),
  };
  const doctors = await Doctor.find(doctorFilter)
    .select("name speciality specialties hospital department degree experience fees consultationFee rating image averageConsultationMinutes")
    .populate("hospital", "name shortName address.city timeZone")
    .populate("department", "name")
    .sort({ name: 1 })
    .lean();

  return response.json({ hospitals, departments, doctors });
}

export async function getAvailableSlots(request, response) {
  const { doctorId, date, from, to } = request.validatedQuery;
  const doctor = await Doctor.findOne({ _id: doctorId, ...approvedDoctorFilter })
    .populate("hospital", "name timeZone")
    .populate("department", "name");
  if (!doctor) throw new AppError(404, "Doctor was not found.");

  const timeZone = doctor.hospital?.timeZone || "Asia/Kolkata";
  const fromStr = date || from;
  const toStr = date || to;
  if (toStr < fromStr || enumerateDates(fromStr, toStr, 35).length > 31) {
    throw new AppError(400, "Choose a date range of 31 days or less.");
  }

  const days = await generateDoctorAvailabilityRange({
    doctor,
    fromStr,
    toStr,
    timeZone,
    includeEmptyDays: Boolean(date),
  });

  return response.json({
    doctor: {
      id: doctor._id,
      name: doctor.name,
      speciality: doctor.speciality,
      hospital: doctor.hospital,
      department: doctor.department,
      consultationFee: doctor.consultationFee ?? doctor.fees ?? 750,
    },
    timeZone,
    availability: days,
  });
}

export async function getScheduleDashboard(request, response) {
  const requestedHospitalId = request.query.hospitalId ? String(request.query.hospitalId) : undefined;
  if (requestedHospitalId && !objectId.safeParse(requestedHospitalId).success) {
    throw new AppError(400, "A valid hospital ID is required.");
  }
  const scope = await resolveScope(request, { requestedHospitalId });

  let timeZone = "Asia/Kolkata";
  if (scope.hospitalId) {
    const hosp = await Hospital.findById(scope.hospitalId).select("timeZone");
    if (hosp?.timeZone) timeZone = hosp.timeZone;
  }
  const todayStr = hospitalClock(timeZone).date;
  const todayUtc = atMidnightUtc(todayStr);

  const doctorFilter = {
    ...approvedDoctorFilter,
    ...(scope.hospitalId ? { hospital: scope.hospitalId } : {}),
    ...(scope.doctorId ? { _id: scope.doctorId } : {}),
  };
  const doctors = await Doctor.find(doctorFilter).populate("hospital", "timeZone name").populate("department", "name");
  const doctorIds = doctors.map((d) => d._id);

  const scheduleFilter = {
    status: "active",
    ...(scope.hospitalId ? { hospitalId: scope.hospitalId } : {}),
    ...(scope.doctorId ? { doctorId: scope.doctorId } : {}),
  };
  const leaveFilter = {
    ...(scope.hospitalId ? { hospitalId: scope.hospitalId } : {}),
    ...(scope.doctorId ? { doctorId: scope.doctorId } : {}),
  };
  const holidayFilter = {
    isActive: true,
    ...(scope.hospitalId ? { hospitalId: scope.hospitalId } : {}),
    date: { $gte: todayUtc },
  };

  const [totalActiveSchedules, approvedTodayLeaves, pendingLeaveRequests, upcomingHolidaysCount, conflicts] = await Promise.all([
    DoctorSchedule.countDocuments(scheduleFilter),
    doctorIds.length
      ? DoctorLeave.find({
        ...leaveFilter,
        doctorId: { $in: doctorIds },
        status: "approved",
        startDate: { $lte: todayUtc },
        endDate: { $gte: todayUtc },
      }).select("doctorId leaveType")
      : [],
    DoctorLeave.countDocuments({ ...leaveFilter, status: "pending" }),
    HospitalHoliday.countDocuments(holidayFilter),
    findHospitalScheduleConflicts({
      ...(scope.hospitalId ? { hospitalId: scope.hospitalId } : {}),
      ...(scope.doctorId ? { doctorId: scope.doctorId } : {}),
    }),
  ]);

  const leaveDoctorSet = new Set(approvedTodayLeaves.map((l) => l.doctorId.toString()));

  let availableDoctorsToday = 0;
  let todayAvailableSlots = 0;
  let fullyBookedDoctors = 0;

  await Promise.all(
    doctors.map(async (doctor) => {
      const docTz = doctor.hospital?.timeZone || timeZone;
      const docToday = hospitalClock(docTz).date;
      const days = await generateDoctorAvailabilityRange({
        doctor,
        fromStr: docToday,
        toStr: docToday,
        timeZone: docTz,
      });
      const dayEntry = days[0];
      if (!dayEntry) return;

      const slots = dayEntry.slots || [];
      const openSlots = slots.filter((s) => !s.isBooked);
      todayAvailableSlots += openSlots.length;

      if (openSlots.length > 0 && !dayEntry.isBlocked) {
        availableDoctorsToday += 1;
      } else if (!dayEntry.isBlocked && slots.length > 0 && openSlots.length === 0 && slots.some((s) => s.status === "booked")) {
        fullyBookedDoctors += 1;
      }
    }),
  );

  return response.json({
    date: todayStr,
    timeZone,
    metrics: {
      totalDoctors: doctors.length,
      availableDoctorsToday,
      doctorsOnLeave: leaveDoctorSet.size,
      totalActiveSchedules,
      todayAvailableSlots,
      fullyBookedDoctors,
      pendingLeaveRequests,
      scheduleConflictsCount: conflicts.length,
      upcomingHolidaysCount,
    },
  });
}

export async function getScheduleCalendar(request, response) {
  const { view, date, hospitalId: reqHosp, departmentId: reqDept, doctorId: reqDoc } = request.validatedQuery;
  const scope = await resolveScope(request, {
    requestedHospitalId: reqHosp,
    requestedDepartmentId: reqDept,
    requestedDoctorId: reqDoc,
  });

  let timeZone = "Asia/Kolkata";
  if (scope.hospitalId) {
    const hosp = await Hospital.findById(scope.hospitalId).select("timeZone");
    if (hosp?.timeZone) timeZone = hosp.timeZone;
  }
  const anchorDate = date || hospitalClock(timeZone).date;
  const bounds = view === "daily"
    ? { fromStr: anchorDate, toStr: anchorDate }
    : view === "monthly"
      ? getMonthBounds(anchorDate)
      : getWeekBounds(anchorDate);

  const doctorFilter = {
    ...approvedDoctorFilter,
    ...(scope.hospitalId ? { hospital: scope.hospitalId } : {}),
    ...(scope.departmentId ? { department: scope.departmentId } : {}),
    ...(scope.doctorId ? { _id: scope.doctorId } : {}),
  };
  const doctors = await Doctor.find(doctorFilter)
    .select("name speciality hospital department consultationFee fees averageConsultationMinutes")
    .populate("hospital", "name timeZone")
    .populate("department", "name")
    .sort({ name: 1 })
    .limit(60);

  const dates = enumerateDates(bounds.fromStr, bounds.toStr, 31);
  const startUtc = atMidnightUtc(bounds.fromStr);
  const endUtc = atMidnightUtc(bounds.toStr);

  const holidayFilter = {
    isActive: true,
    ...(scope.hospitalId ? { hospitalId: scope.hospitalId } : {}),
    $or: [{ date: { $gte: startUtc, $lte: endUtc } }, { isRecurringAnnual: true }],
  };
  const holidays = await HospitalHoliday.find(holidayFilter).populate("hospitalId", "name").sort({ date: 1 });

  const doctorCalendars = await Promise.all(
    doctors.map(async (doctor) => {
      const docTz = doctor.hospital?.timeZone || timeZone;
      const days = await generateDoctorAvailabilityRange({
        doctor,
        fromStr: bounds.fromStr,
        toStr: bounds.toStr,
        timeZone: docTz,
        includeEmptyDays: true,
      });

      const dayCells = days.map((day) => {
        const totalSlots = day.slots.length;
        const availableSlots = day.slots.filter((s) => !s.isBooked).length;
        const bookedSlots = day.slots.filter((s) => s.status === "booked").length;
        let cellStatus = "off_duty";
        if (day.holiday) cellStatus = "holiday";
        else if (day.leaves.length > 0 && (day.isBlocked || availableSlots === 0)) cellStatus = "on_leave";
        else if (day.leaves.length > 0) cellStatus = "half_day_leave";
        else if (day.isBlocked) cellStatus = "blocked";
        else if (totalSlots === 0) cellStatus = "off_duty";
        else if (availableSlots === 0 && bookedSlots > 0) cellStatus = "fully_booked";
        else if (bookedSlots > 0 && availableSlots > 0) cellStatus = "partially_booked";
        else if (availableSlots > 0) cellStatus = "available";
        else cellStatus = "past";

        return {
          date: day.dateStr,
          status: cellStatus,
          totalSlots,
          availableSlots,
          bookedSlots,
          blockReason: day.blockReason,
          holiday: day.holiday,
          leaves: day.leaves,
          schedules: day.schedules,
        };
      });

      return {
        doctor: {
          id: doctor._id.toString(),
          name: doctor.name,
          speciality: doctor.speciality,
          hospitalId: doctor.hospital?._id?.toString?.() || null,
          hospitalName: doctor.hospital?.name || "",
          departmentId: doctor.department?._id?.toString?.() || null,
          departmentName: doctor.department?.name || "",
        },
        days: dayCells,
      };
    }),
  );

  return response.json({
    view,
    anchorDate,
    from: bounds.fromStr,
    to: bounds.toStr,
    dates,
    holidays: holidays
      .filter((h) => dates.some((d) => doesHolidayCoverDate(h, d)))
      .map((h) => ({
        id: h._id.toString(),
        name: h.name,
        date: toDateStr(h.date),
        holidayType: h.holidayType,
        hospitalId: h.hospitalId?._id?.toString?.() || h.hospitalId?.toString?.(),
        hospitalName: h.hospitalId?.name || "",
        isRecurringAnnual: Boolean(h.isRecurringAnnual),
      })),
    doctors: doctorCalendars,
  });
}

export async function getScheduleConflicts(request, response) {
  const requestedHospitalId = request.query.hospitalId ? String(request.query.hospitalId) : undefined;
  if (requestedHospitalId && !objectId.safeParse(requestedHospitalId).success) {
    throw new AppError(400, "A valid hospital ID is required.");
  }
  const hospitalId = resolveScopedHospitalId(request.user, requestedHospitalId);
  const overlappingSchedules = await findHospitalScheduleConflicts({
    ...(hospitalId ? { hospitalId } : {}),
  });

  // Also check approved leaves that overlap existing upcoming confirmed/pending appointments
  const todayUtc = atMidnightUtc(hospitalClock("Asia/Kolkata").date);
  const approvedFutureLeaves = await DoctorLeave.find({
    status: "approved",
    endDate: { $gte: todayUtc },
    ...(hospitalId ? { hospitalId } : {}),
  })
    .populate("doctorId", "name")
    .populate("hospitalId", "name")
    .limit(50);

  const leaveAppointmentConflicts = [];
  for (const leave of approvedFutureLeaves) {
    const startUtc = leave.startDate > todayUtc ? leave.startDate : todayUtc;
    const endExclusive = new Date(leave.endDate.valueOf() + 86400000);
    const affectedAppointments = await Appointment.countDocuments({
      doctor: leave.doctorId?._id || leave.doctorId,
      date: { $gte: startUtc, $lt: endExclusive },
      status: { $in: ["pending", "confirmed"] },
    });
    if (affectedAppointments > 0) {
      leaveAppointmentConflicts.push({
        type: "leave_appointment_overlap",
        leaveId: leave._id.toString(),
        doctorId: leave.doctorId?._id?.toString?.() || "",
        doctorName: leave.doctorId?.name || "Clinician",
        hospitalName: leave.hospitalId?.name || "",
        startDate: toDateStr(leave.startDate),
        endDate: toDateStr(leave.endDate),
        leaveType: leave.leaveType,
        affectedAppointmentsCount: affectedAppointments,
      });
    }
  }

  return response.json({
    conflicts: [...overlappingSchedules, ...leaveAppointmentConflicts],
    overlappingSchedulesCount: overlappingSchedules.length,
    leaveAppointmentConflictsCount: leaveAppointmentConflicts.length,
  });
}

export async function listSchedules(request, response) {
  const { hospitalId: reqHosp, departmentId, doctorId, status, scheduleType, workingDay } = request.query;
  for (const [label, val] of [["hospital ID", reqHosp], ["department ID", departmentId], ["doctor ID", doctorId]]) {
    if (val && !objectId.safeParse(String(val)).success) {
      throw new AppError(400, `A valid ${label} is required.`);
    }
  }
  const scope = await resolveScope(request, {
    requestedHospitalId: reqHosp ? String(reqHosp) : undefined,
    requestedDepartmentId: departmentId ? String(departmentId) : undefined,
    requestedDoctorId: doctorId ? String(doctorId) : undefined,
  });

  const filter = {
    ...(scope.hospitalId ? { hospitalId: scope.hospitalId } : {}),
    ...(scope.departmentId ? { departmentId: scope.departmentId } : {}),
    ...(scope.doctorId ? { doctorId: scope.doctorId } : {}),
    ...(status && status !== "all" ? { status: String(status) } : {}),
    ...(scheduleType && scheduleType !== "all" ? { scheduleType: String(scheduleType) } : {}),
    ...(workingDay && workingDay !== "all" ? { workingDays: String(workingDay) } : {}),
  };

  const schedules = await DoctorSchedule.find(filter)
    .populate("hospitalId", "name shortName address.city timeZone")
    .populate("departmentId", "name")
    .populate("doctorId", "name speciality degree experience fees consultationFee")
    .sort({ effectiveStartDate: -1, startTime: 1 })
    .limit(200);

  return response.json({ schedules });
}

export async function createSchedule(request, response) {
  const targetHospitalId = resolveScopedHospitalId(request.user, request.body.hospitalId);
  if (!targetHospitalId) {
    throw new AppError(400, "Select a hospital for this doctor schedule.");
  }

  const [hospital, department, doctor] = await Promise.all([
    Hospital.findOne({ _id: targetHospitalId, isActive: true }),
    Department.findOne({ _id: request.body.departmentId, hospital: targetHospitalId, isActive: true }),
    Doctor.findOne({ _id: request.body.doctorId, isActive: true }),
  ]);

  if (!hospital) throw new AppError(404, "Selected hospital was not found.");
  if (!department) throw new AppError(400, "Selected department does not belong to this hospital.");
  if (!doctor) throw new AppError(404, "Selected doctor was not found.");
  const doctorHospitalId = (doctor.hospital?._id || doctor.hospital)?.toString();
  if (doctorHospitalId && doctorHospitalId !== targetHospitalId) {
    throw new AppError(400, "Selected doctor is assigned to a different hospital.");
  }

  if (request.body.status === "active") {
    const conflicts = await detectScheduleOverlaps({
      doctorId: doctor._id,
      workingDays: request.body.workingDays,
      startTime: request.body.startTime,
      endTime: request.body.endTime,
      effectiveStartDate: request.body.effectiveStartDate,
      effectiveEndDate: request.body.effectiveEndDate,
    });
    if (conflicts.length > 0) {
      throw new AppError(409, "This schedule overlaps an existing active schedule for the doctor.", { conflicts });
    }
  }

  const schedule = await DoctorSchedule.create({
    hospitalId: hospital._id,
    departmentId: department._id,
    doctorId: doctor._id,
    scheduleType: request.body.scheduleType,
    workingDays: [...new Set(request.body.workingDays)],
    startTime: request.body.startTime,
    endTime: request.body.endTime,
    breakStartTime: request.body.breakStartTime || "",
    breakEndTime: request.body.breakEndTime || "",
    slotDuration: request.body.slotDuration,
    consultationFee: request.body.consultationFee,
    effectiveStartDate: atMidnightUtc(request.body.effectiveStartDate),
    effectiveEndDate: request.body.effectiveEndDate ? atMidnightUtc(request.body.effectiveEndDate) : null,
    status: request.body.status,
    notes: request.body.notes || "",
    createdBy: request.user._id,
    updatedBy: request.user._id,
  });

  await AuditLog.create({
    actor: request.user._id,
    action: "doctor_schedule.created",
    resourceType: "DoctorSchedule",
    resourceId: schedule._id,
    metadata: {
      hospitalId: hospital._id,
      doctorId: doctor._id,
      departmentId: department._id,
      workingDays: schedule.workingDays,
      startTime: schedule.startTime,
      endTime: schedule.endTime,
    },
  });

  const populated = await DoctorSchedule.findById(schedule._id)
    .populate("hospitalId", "name shortName address.city timeZone")
    .populate("departmentId", "name")
    .populate("doctorId", "name speciality degree experience fees consultationFee");

  publishAvailabilityUpdate(request.app.locals.io, doctor._id, [atMidnightUtc(hospitalClock(hospital.timeZone || "Asia/Kolkata").date)]);
  return response.status(201).json({ schedule: populated });
}

export async function updateSchedule(request, response) {
  const id = objectId.safeParse(request.params.id);
  if (!id.success) throw new AppError(400, "A valid schedule ID is required.");

  const existing = await DoctorSchedule.findById(id.data);
  if (!existing) throw new AppError(404, "Doctor schedule was not found.");

  const existingHospitalId = (existing.hospitalId?._id || existing.hospitalId)?.toString();
  const scopedHospitalId = resolveScopedHospitalId(request.user, existingHospitalId);
  if (request.body.hospitalId && request.body.hospitalId !== scopedHospitalId) {
    throw new AppError(403, "Schedule hospital cannot be reassigned outside your scope.");
  }

  const nextDepartmentId = request.body.departmentId || (existing.departmentId?._id || existing.departmentId)?.toString();
  const nextDoctorId = request.body.doctorId || (existing.doctorId?._id || existing.doctorId)?.toString();
  const nextWorkingDays = request.body.workingDays ? [...new Set(request.body.workingDays)] : existing.workingDays;
  const nextStartTime = request.body.startTime || existing.startTime;
  const nextEndTime = request.body.endTime || existing.endTime;
  const nextBreakStart = request.body.breakStartTime !== undefined ? request.body.breakStartTime : (existing.breakStartTime || "");
  const nextBreakEnd = request.body.breakEndTime !== undefined ? request.body.breakEndTime : (existing.breakEndTime || "");
  const nextEffStart = request.body.effectiveStartDate ? atMidnightUtc(request.body.effectiveStartDate) : existing.effectiveStartDate;
  const nextEffEnd = request.body.effectiveEndDate !== undefined
    ? (request.body.effectiveEndDate ? atMidnightUtc(request.body.effectiveEndDate) : null)
    : existing.effectiveEndDate;
  const nextStatus = request.body.status || existing.status;

  if (nextEndTime <= nextStartTime) {
    throw new AppError(400, "End time must be after start time.");
  }
  if ((nextBreakStart && !nextBreakEnd) || (!nextBreakStart && nextBreakEnd)) {
    throw new AppError(400, "Provide both break start and break end times, or leave both empty.");
  }
  if (nextBreakStart && nextBreakEnd && (nextBreakEnd <= nextBreakStart || nextBreakStart < nextStartTime || nextBreakEnd > nextEndTime)) {
    throw new AppError(400, "Break times must sit within working hours.");
  }
  if (nextEffEnd && nextEffEnd < nextEffStart) {
    throw new AppError(400, "Effective end date must be on or after the effective start date.");
  }

  const [department, doctor] = await Promise.all([
    Department.findOne({ _id: nextDepartmentId, hospital: scopedHospitalId, isActive: true }),
    Doctor.findOne({ _id: nextDoctorId, isActive: true }),
  ]);
  if (!department) throw new AppError(400, "Selected department does not belong to this hospital.");
  const nextDocHospitalId = (doctor?.hospital?._id || doctor?.hospital)?.toString();
  if (!doctor || (nextDocHospitalId && nextDocHospitalId !== scopedHospitalId)) {
    throw new AppError(400, "Selected doctor does not belong to this hospital.");
  }

  if (nextStatus === "active") {
    const conflicts = await detectScheduleOverlaps({
      doctorId: nextDoctorId,
      workingDays: nextWorkingDays,
      startTime: nextStartTime,
      endTime: nextEndTime,
      effectiveStartDate: nextEffStart,
      effectiveEndDate: nextEffEnd,
      excludeScheduleId: existing._id,
    });
    if (conflicts.length > 0) {
      throw new AppError(409, "Updated schedule overlaps an existing active schedule for the doctor.", { conflicts });
    }
  }

  Object.assign(existing, {
    departmentId: nextDepartmentId,
    doctorId: nextDoctorId,
    scheduleType: request.body.scheduleType || existing.scheduleType,
    workingDays: nextWorkingDays,
    startTime: nextStartTime,
    endTime: nextEndTime,
    breakStartTime: nextBreakStart,
    breakEndTime: nextBreakEnd,
    slotDuration: request.body.slotDuration ?? existing.slotDuration,
    consultationFee: request.body.consultationFee ?? existing.consultationFee,
    effectiveStartDate: nextEffStart,
    effectiveEndDate: nextEffEnd,
    status: nextStatus,
    notes: request.body.notes !== undefined ? request.body.notes : existing.notes,
    updatedBy: request.user._id,
  });
  await existing.save();

  await AuditLog.create({
    actor: request.user._id,
    action: "doctor_schedule.updated",
    resourceType: "DoctorSchedule",
    resourceId: existing._id,
    metadata: { status: existing.status, workingDays: existing.workingDays, startTime: existing.startTime, endTime: existing.endTime },
  });

  const populated = await DoctorSchedule.findById(existing._id)
    .populate("hospitalId", "name shortName address.city timeZone")
    .populate("departmentId", "name")
    .populate("doctorId", "name speciality degree experience fees consultationFee");

  publishAvailabilityUpdate(request.app.locals.io, doctor._id, [atMidnightUtc(hospitalClock("Asia/Kolkata").date)]);
  return response.json({ schedule: populated });
}

export async function updateScheduleStatus(request, response) {
  const id = objectId.safeParse(request.params.id);
  if (!id.success) throw new AppError(400, "A valid schedule ID is required.");

  const schedule = await DoctorSchedule.findById(id.data);
  if (!schedule) throw new AppError(404, "Doctor schedule was not found.");
  resolveScopedHospitalId(request.user, (schedule.hospitalId?._id || schedule.hospitalId)?.toString());

  if (request.body.status === "active" && schedule.status !== "active") {
    const conflicts = await detectScheduleOverlaps({
      doctorId: schedule.doctorId?._id || schedule.doctorId,
      workingDays: schedule.workingDays,
      startTime: schedule.startTime,
      endTime: schedule.endTime,
      effectiveStartDate: schedule.effectiveStartDate,
      effectiveEndDate: schedule.effectiveEndDate,
      excludeScheduleId: schedule._id,
    });
    if (conflicts.length > 0) {
      throw new AppError(409, "Cannot activate schedule because it overlaps another active schedule.", { conflicts });
    }
  }

  schedule.status = request.body.status;
  schedule.updatedBy = request.user._id;
  await schedule.save();

  await AuditLog.create({
    actor: request.user._id,
    action: "doctor_schedule.status_changed",
    resourceType: "DoctorSchedule",
    resourceId: schedule._id,
    metadata: { status: schedule.status },
  });

  publishAvailabilityUpdate(request.app.locals.io, schedule.doctorId, [atMidnightUtc(hospitalClock("Asia/Kolkata").date)]);
  const populated = await DoctorSchedule.findById(schedule._id)
    .populate("hospitalId", "name shortName address.city timeZone")
    .populate("departmentId", "name")
    .populate("doctorId", "name speciality degree experience fees consultationFee");
  return response.json({ schedule: populated });
}

export async function deleteSchedule(request, response) {
  const id = objectId.safeParse(request.params.id);
  if (!id.success) throw new AppError(400, "A valid schedule ID is required.");

  const schedule = await DoctorSchedule.findById(id.data);
  if (!schedule) throw new AppError(404, "Doctor schedule was not found.");
  resolveScopedHospitalId(request.user, (schedule.hospitalId?._id || schedule.hospitalId)?.toString());

  const todayUtc = atMidnightUtc(hospitalClock("Asia/Kolkata").date);
  const activeAppointments = await Appointment.countDocuments({
    scheduleId: schedule._id,
    date: { $gte: todayUtc },
    status: { $in: ["pending", "confirmed", "checked-in", "in-consultation"] },
  });
  if (activeAppointments > 0) {
    throw new AppError(409, "Upcoming appointments are booked on this schedule. Suspend or deactivate it instead.");
  }

  await DoctorSchedule.deleteOne({ _id: schedule._id });
  await AuditLog.create({
    actor: request.user._id,
    action: "doctor_schedule.deleted",
    resourceType: "DoctorSchedule",
    resourceId: schedule._id,
    metadata: { doctorId: schedule.doctorId, hospitalId: schedule.hospitalId },
  });

  publishAvailabilityUpdate(request.app.locals.io, schedule.doctorId, [todayUtc]);
  return response.json({ deleted: true, id: schedule._id.toString() });
}

export async function listLeaves(request, response) {
  const { hospitalId: reqHosp, doctorId: reqDoc, status, leaveType } = request.query;
  for (const [label, val] of [["hospital ID", reqHosp], ["doctor ID", reqDoc]]) {
    if (val && !objectId.safeParse(String(val)).success) {
      throw new AppError(400, `A valid ${label} is required.`);
    }
  }
  const scope = await resolveScope(request, {
    requestedHospitalId: reqHosp ? String(reqHosp) : undefined,
    requestedDoctorId: reqDoc ? String(reqDoc) : undefined,
  });

  const filter = {
    ...(scope.hospitalId ? { hospitalId: scope.hospitalId } : {}),
    ...(scope.doctorId ? { doctorId: scope.doctorId } : {}),
    ...(status && status !== "all" ? { status: String(status) } : {}),
    ...(leaveType && leaveType !== "all" ? { leaveType: String(leaveType) } : {}),
  };

  const leaves = await DoctorLeave.find(filter)
    .populate("hospitalId", "name shortName")
    .populate("departmentId", "name")
    .populate("doctorId", "name speciality")
    .populate("requestedBy", "name role")
    .populate("reviewedBy", "name role")
    .sort({ startDate: -1, createdAt: -1 })
    .limit(200);

  return response.json({ leaves });
}

export async function createLeave(request, response) {
  let doctor;
  let initialStatus = "pending";
  if (request.user.role === "doctor") {
    doctor = await resolveDoctorProfile(request.user);
    if (request.body.doctorId && request.body.doctorId !== doctor._id.toString()) {
      throw new AppError(403, "You can only request leave for your own profile.");
    }
  } else {
    const hospitalId = resolveScopedHospitalId(request.user, request.body.hospitalId);
    if (!request.body.doctorId) throw new AppError(400, "Select a doctor for this leave request.");
    doctor = await Doctor.findOne({ _id: request.body.doctorId, isActive: true });
    if (!doctor) throw new AppError(404, "Doctor was not found.");
    const leaveDocHospitalId = (doctor.hospital?._id || doctor.hospital)?.toString();
    if (hospitalId && leaveDocHospitalId !== hospitalId) {
      throw new AppError(403, "You can only manage leave for doctors in your assigned hospital.");
    }
    initialStatus = "approved";
  }

  if (!doctor.hospital || !doctor.department) {
    throw new AppError(400, "Doctor must be assigned to a hospital and department before creating leave.");
  }

  const startUtc = atMidnightUtc(request.body.startDate);
  const endUtc = atMidnightUtc(request.body.endDate);

  const overlappingLeaves = await DoctorLeave.find({
    doctorId: doctor._id,
    status: { $in: ["pending", "approved"] },
    startDate: { $lte: endUtc },
    endDate: { $gte: startUtc },
  });
  const hasSameOverlap = overlappingLeaves.some((item) => dateRangesOverlap(item.startDate, item.endDate, startUtc, endUtc));
  if (hasSameOverlap) {
    throw new AppError(409, "A pending or approved leave request already overlaps these dates.");
  }

  const leave = await DoctorLeave.create({
    hospitalId: doctor.hospital?._id || doctor.hospital,
    departmentId: doctor.department?._id || doctor.department,
    doctorId: doctor._id,
    leaveType: request.body.leaveType,
    halfDayPeriod: request.body.leaveType === "half_day" ? request.body.halfDayPeriod : null,
    startDate: startUtc,
    endDate: endUtc,
    startTime: request.body.startTime || "",
    endTime: request.body.endTime || "",
    reason: request.body.reason,
    status: initialStatus,
    requestedBy: request.user._id,
    ...(initialStatus === "approved" ? { reviewedBy: request.user._id, reviewedAt: new Date(), reviewNote: "Approved on creation by hospital admin." } : {}),
  });

  if (initialStatus === "approved") {
    await syncAvailabilityForLeaveOrHoliday({
      doctorIds: [doctor._id],
      startDateStr: request.body.startDate,
      endDateStr: request.body.endDate,
      io: request.app.locals.io,
    });
  }

  await AuditLog.create({
    actor: request.user._id,
    action: "doctor_leave.created",
    resourceType: "DoctorLeave",
    resourceId: leave._id,
    metadata: { doctorId: doctor._id, leaveType: leave.leaveType, status: leave.status, startDate: request.body.startDate, endDate: request.body.endDate },
  });

  const populated = await DoctorLeave.findById(leave._id)
    .populate("hospitalId", "name shortName")
    .populate("departmentId", "name")
    .populate("doctorId", "name speciality");
  return response.status(201).json({ leave: populated });
}

export async function reviewLeave(request, response) {
  const id = objectId.safeParse(request.params.id);
  if (!id.success) throw new AppError(400, "A valid leave ID is required.");

  const leave = await DoctorLeave.findById(id.data).populate("doctorId", "user name");
  if (!leave) throw new AppError(404, "Leave request was not found.");
  resolveScopedHospitalId(request.user, (leave.hospitalId?._id || leave.hospitalId)?.toString());

  if (leave.status !== "pending") {
    throw new AppError(409, `This leave request has already been ${leave.status}.`);
  }

  leave.status = request.body.status;
  leave.reviewedBy = request.user._id;
  leave.reviewedAt = new Date();
  leave.reviewNote = request.body.reviewNote || "";
  await leave.save();

  let conflictingAppointmentsCount = 0;
  if (leave.status === "approved") {
    const startStr = toDateStr(leave.startDate);
    const endStr = toDateStr(leave.endDate);
    await syncAvailabilityForLeaveOrHoliday({
      doctorIds: [leave.doctorId?._id || leave.doctorId],
      startDateStr: startStr,
      endDateStr: endStr,
      io: request.app.locals.io,
    });
    const endExclusive = new Date(leave.endDate.valueOf() + 86400000);
    conflictingAppointmentsCount = await Appointment.countDocuments({
      doctor: leave.doctorId?._id || leave.doctorId,
      date: { $gte: leave.startDate, $lt: endExclusive },
      status: { $in: ["pending", "confirmed"] },
    });
  }

  if (leave.doctorId?.user) {
    await Notification.create({
      user: leave.doctorId.user,
      type: "system",
      title: `Leave request ${leave.status}`,
      message: `Your ${leave.leaveType.replace("_", " ")} request (${toDateStr(leave.startDate)} to ${toDateStr(leave.endDate)}) was ${leave.status}.`,
    });
  }

  await AuditLog.create({
    actor: request.user._id,
    action: `doctor_leave.${leave.status}`,
    resourceType: "DoctorLeave",
    resourceId: leave._id,
    metadata: { doctorId: leave.doctorId?._id || leave.doctorId, reviewNote: leave.reviewNote, conflictingAppointmentsCount },
  });

  const populated = await DoctorLeave.findById(leave._id)
    .populate("hospitalId", "name shortName")
    .populate("departmentId", "name")
    .populate("doctorId", "name speciality")
    .populate("reviewedBy", "name role");
  return response.json({ leave: populated, conflictingAppointmentsCount });
}

export async function cancelLeave(request, response) {
  const id = objectId.safeParse(request.params.id);
  if (!id.success) throw new AppError(400, "A valid leave ID is required.");

  const leave = await DoctorLeave.findById(id.data);
  if (!leave) throw new AppError(404, "Leave request was not found.");

  if (request.user.role === "doctor") {
    const doctor = await resolveDoctorProfile(request.user);
    if ((leave.doctorId?._id || leave.doctorId)?.toString() !== doctor._id.toString()) {
      throw new AppError(403, "You can only cancel your own leave requests.");
    }
  } else {
    resolveScopedHospitalId(request.user, (leave.hospitalId?._id || leave.hospitalId)?.toString());
  }

  if (!["pending", "approved"].includes(leave.status)) {
    throw new AppError(409, `Leave with status ${leave.status} cannot be cancelled.`);
  }

  const wasApproved = leave.status === "approved";
  leave.status = "cancelled";
  await leave.save();

  if (wasApproved) {
    await syncAvailabilityForLeaveOrHoliday({
      doctorIds: [leave.doctorId],
      startDateStr: toDateStr(leave.startDate),
      endDateStr: toDateStr(leave.endDate),
      io: request.app.locals.io,
    });
  }

  await AuditLog.create({
    actor: request.user._id,
    action: "doctor_leave.cancelled",
    resourceType: "DoctorLeave",
    resourceId: leave._id,
    metadata: { doctorId: leave.doctorId },
  });

  return response.json({ leave });
}

export async function listHolidays(request, response) {
  const { hospitalId: reqHosp, from, to } = request.query;
  if (reqHosp && !objectId.safeParse(String(reqHosp)).success) {
    throw new AppError(400, "A valid hospital ID is required.");
  }

  const scope = await resolveScope(request, {
    requestedHospitalId: reqHosp ? String(reqHosp) : undefined,
  });

  const filter = {
    isActive: true,
    ...(scope.hospitalId ? { hospitalId: scope.hospitalId } : {}),
    ...(from || to ? {
      date: {
        ...(from ? { $gte: atMidnightUtc(String(from)) } : {}),
        ...(to ? { $lte: atMidnightUtc(String(to)) } : {}),
      },
    } : {}),
  };

  const holidays = await HospitalHoliday.find(filter)
    .populate("hospitalId", "name shortName")
    .populate("createdBy", "name role")
    .sort({ date: 1 })
    .limit(200);

  return response.json({ holidays });
}

export async function createHoliday(request, response) {
  const hospitalId = resolveScopedHospitalId(request.user, request.body.hospitalId);
  if (!hospitalId) throw new AppError(400, "Select a hospital for this holiday.");

  const hospital = await Hospital.findOne({ _id: hospitalId, isActive: true });
  if (!hospital) throw new AppError(404, "Hospital was not found.");

  const dateUtc = atMidnightUtc(request.body.date);
  const existing = await HospitalHoliday.findOne({ hospitalId, date: dateUtc, isActive: true });
  if (existing) {
    throw new AppError(409, `A holiday ("${existing.name}") is already scheduled on ${request.body.date}.`);
  }

  const holiday = await HospitalHoliday.create({
    hospitalId,
    name: request.body.name,
    date: dateUtc,
    holidayType: request.body.holidayType,
    description: request.body.description || "",
    isRecurringAnnual: Boolean(request.body.isRecurringAnnual),
    isActive: true,
    createdBy: request.user._id,
  });

  await syncAvailabilityForLeaveOrHoliday({
    hospitalId,
    startDateStr: request.body.date,
    endDateStr: request.body.date,
    io: request.app.locals.io,
  });

  await AuditLog.create({
    actor: request.user._id,
    action: "hospital_holiday.created",
    resourceType: "HospitalHoliday",
    resourceId: holiday._id,
    metadata: { hospitalId, name: holiday.name, date: request.body.date },
  });

  const populated = await HospitalHoliday.findById(holiday._id).populate("hospitalId", "name shortName");
  return response.status(201).json({ holiday: populated });
}

export async function deleteHoliday(request, response) {
  const id = objectId.safeParse(request.params.id);
  if (!id.success) throw new AppError(400, "A valid holiday ID is required.");

  const holiday = await HospitalHoliday.findOne({ _id: id.data, isActive: true });
  if (!holiday) throw new AppError(404, "Holiday was not found.");
  resolveScopedHospitalId(request.user, (holiday.hospitalId?._id || holiday.hospitalId)?.toString());

  holiday.isActive = false;
  await holiday.save();

  await syncAvailabilityForLeaveOrHoliday({
    hospitalId: holiday.hospitalId,
    startDateStr: toDateStr(holiday.date),
    endDateStr: toDateStr(holiday.date),
    io: request.app.locals.io,
  });

  await AuditLog.create({
    actor: request.user._id,
    action: "hospital_holiday.deleted",
    resourceType: "HospitalHoliday",
    resourceId: holiday._id,
    metadata: { hospitalId: holiday.hospitalId, date: toDateStr(holiday.date) },
  });

  return response.json({ deleted: true, id: holiday._id.toString() });
}

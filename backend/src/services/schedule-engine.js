import mongoose from "mongoose";
import { Appointment, Doctor, DoctorAvailability, DoctorLeave, DoctorSchedule, HospitalHoliday } from "../models/index.js";
import { WORKING_DAYS } from "../constants/schedules.js";
import { hospitalClock, isPastSlot } from "../helpers/time.js";
import { publishAvailabilityUpdate } from "./appointment-events.js";

const ACTIVE_BOOKING_STATUSES = ["pending", "confirmed", "checked-in", "in-consultation", "completed"];

export const atMidnightUtc = (value) => (value instanceof Date ? new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate())) : new Date(`${value}T00:00:00.000Z`));

export const toDateStr = (value) => {
  if (!value) return "";
  if (typeof value === "string") return value.slice(0, 10);
  if (value instanceof Date && !Number.isNaN(value.valueOf())) return value.toISOString().slice(0, 10);
  return "";
};

export function shiftDateStr(dateStr, days) {
  const date = atMidnightUtc(dateStr);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function enumerateDates(fromStr, toStr, maxDays = 62) {
  const dates = [];
  let cursor = fromStr;
  let guard = 0;
  while (cursor <= toStr && guard < maxDays) {
    dates.push(cursor);
    cursor = shiftDateStr(cursor, 1);
    guard += 1;
  }
  return dates;
}

export function timeToMinutes(hhmm) {
  if (typeof hhmm !== "string") return null;
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(hhmm.trim());
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

export function minutesToTime(totalMinutes) {
  const hrs = String(Math.floor(totalMinutes / 60)).padStart(2, "0");
  const mins = String(totalMinutes % 60).padStart(2, "0");
  return `${hrs}:${mins}`;
}

export function dayOfWeekUtc(dateStr) {
  const utcDay = atMidnightUtc(dateStr).getUTCDay(); // 0=Sun..6=Sat
  return WORKING_DAYS[(utcDay + 6) % 7];
}

export function dateRangesOverlap(aStart, aEnd, bStart, bEnd) {
  const startA = toDateStr(aStart);
  const endA = aEnd ? toDateStr(aEnd) : "9999-12-31";
  const startB = toDateStr(bStart);
  const endB = bEnd ? toDateStr(bEnd) : "9999-12-31";
  return startA <= endB && startB <= endA;
}

export function timeWindowsOverlap(aStart, aEnd, bStart, bEnd) {
  const sA = timeToMinutes(aStart);
  const eA = timeToMinutes(aEnd);
  const sB = timeToMinutes(bStart);
  const eB = timeToMinutes(bEnd);
  if (sA === null || eA === null || sB === null || eB === null) return false;
  return sA < eB && sB < eA;
}

export function buildSlotsFromSchedule(schedule) {
  const startMins = timeToMinutes(schedule.startTime);
  const endMins = timeToMinutes(schedule.endTime);
  const duration = Number(schedule.slotDuration) || 15;
  if (startMins === null || endMins === null || duration < 5 || endMins <= startMins) return [];

  const breakStartMins = schedule.breakStartTime ? timeToMinutes(schedule.breakStartTime) : null;
  const breakEndMins = schedule.breakEndTime ? timeToMinutes(schedule.breakEndTime) : null;
  const hasBreak = breakStartMins !== null && breakEndMins !== null && breakEndMins > breakStartMins;

  const slots = [];
  for (let cursor = startMins; cursor + duration <= endMins; cursor += duration) {
    const slotEnd = cursor + duration;
    if (hasBreak && cursor < breakEndMins && breakStartMins < slotEnd) {
      continue;
    }
    slots.push({
      startAt: minutesToTime(cursor),
      endTime: minutesToTime(slotEnd),
      scheduleId: schedule._id?.toString?.() || null,
      consultationFee: schedule.consultationFee,
      scheduleType: schedule.scheduleType,
      slotDuration: duration,
    });
  }
  return slots;
}

export function doesScheduleCoverDate(schedule, dateStr) {
  if (!schedule || schedule.status !== "active") return false;
  const startStr = toDateStr(schedule.effectiveStartDate);
  const endStr = schedule.effectiveEndDate ? toDateStr(schedule.effectiveEndDate) : null;
  if (!startStr || dateStr < startStr) return false;
  if (endStr && dateStr > endStr) return false;
  const weekday = dayOfWeekUtc(dateStr);
  return Array.isArray(schedule.workingDays) && schedule.workingDays.includes(weekday);
}

export function doesHolidayCoverDate(holiday, dateStr) {
  if (!holiday || holiday.isActive === false) return false;
  const hDateStr = toDateStr(holiday.date);
  if (!hDateStr) return false;
  if (hDateStr === dateStr) return true;
  if (holiday.isRecurringAnnual) {
    return hDateStr.slice(5) === dateStr.slice(5) && hDateStr.slice(0, 4) <= dateStr.slice(0, 4);
  }
  return false;
}

export function doesLeaveCoverDate(leave, dateStr) {
  if (!leave || leave.status !== "approved") return false;
  const startStr = toDateStr(leave.startDate);
  const endStr = toDateStr(leave.endDate);
  return Boolean(startStr && endStr && startStr <= dateStr && dateStr <= endStr);
}

export function isSlotBlockedByLeave(leave, slotStr, scheduleStartTime = "09:00", scheduleEndTime = "17:00") {
  if (!leave || leave.status !== "approved") return false;
  const slotMins = timeToMinutes(slotStr);
  if (slotMins === null) return false;

  if (leave.startTime && leave.endTime) {
    const lStart = timeToMinutes(leave.startTime);
    const lEnd = timeToMinutes(leave.endTime);
    if (lStart !== null && lEnd !== null && lEnd > lStart) {
      return slotMins >= lStart && slotMins < lEnd;
    }
  }

  if (leave.leaveType === "full_day" || leave.leaveType === "emergency") {
    return true;
  }

  if (leave.leaveType === "half_day") {
    if (leave.halfDayPeriod === "morning") {
      return slotMins < 13 * 60;
    }
    if (leave.halfDayPeriod === "afternoon") {
      return slotMins >= 13 * 60;
    }
    const sStart = timeToMinutes(scheduleStartTime) ?? 9 * 60;
    const sEnd = timeToMinutes(scheduleEndTime) ?? 17 * 60;
    const mid = Math.floor((sStart + sEnd) / 2);
    return slotMins < mid;
  }

  return false;
}

export function canQueryModel(Model, method = "find") {
  return mongoose.connection.readyState === 1 || Boolean(Model?.[method]?.mock);
}

export async function detectScheduleOverlaps({
  doctorId,
  workingDays,
  startTime,
  endTime,
  effectiveStartDate,
  effectiveEndDate,
  excludeScheduleId = null,
}) {
  if (!canQueryModel(DoctorSchedule, "find")) return [];
  const filter = {
    doctorId,
    status: "active",
    ...(excludeScheduleId ? { _id: { $ne: excludeScheduleId } } : {}),
  };
  const existing = await DoctorSchedule.find(filter)
    .populate("hospitalId", "name")
    .populate("departmentId", "name");

  const daySet = new Set(workingDays || []);
  const conflicts = [];
  for (const item of existing) {
    if (!dateRangesOverlap(effectiveStartDate, effectiveEndDate, item.effectiveStartDate, item.effectiveEndDate)) {
      continue;
    }
    const sharedDays = (item.workingDays || []).filter((day) => daySet.has(day));
    if (sharedDays.length === 0) continue;
    if (!timeWindowsOverlap(startTime, endTime, item.startTime, item.endTime)) continue;
    conflicts.push({
      scheduleId: item._id.toString(),
      scheduleType: item.scheduleType,
      hospitalName: item.hospitalId?.name || "",
      departmentName: item.departmentId?.name || "",
      sharedDays,
      startTime: item.startTime,
      endTime: item.endTime,
      effectiveStartDate: toDateStr(item.effectiveStartDate),
      effectiveEndDate: item.effectiveEndDate ? toDateStr(item.effectiveEndDate) : null,
    });
  }
  return conflicts;
}

export async function findHospitalScheduleConflicts(filter = {}) {
  if (!canQueryModel(DoctorSchedule, "find")) return [];
  const queryFilter = {
    status: "active",
    ...(filter.hospitalId ? { hospitalId: filter.hospitalId } : {}),
    ...(filter.departmentId ? { departmentId: filter.departmentId } : {}),
    ...(filter.doctorId ? { doctorId: filter.doctorId } : {}),
  };
  const schedules = await DoctorSchedule.find(queryFilter)
    .populate("doctorId", "name speciality")
    .populate("hospitalId", "name")
    .populate("departmentId", "name")
    .sort({ effectiveStartDate: 1, startTime: 1 });

  const byDoctor = new Map();
  for (const item of schedules) {
    const key = item.doctorId?._id?.toString?.() || item.doctorId?.toString?.();
    if (!key) continue;
    if (!byDoctor.has(key)) byDoctor.set(key, []);
    byDoctor.get(key).push(item);
  }

  const conflicts = [];
  for (const [, list] of byDoctor.entries()) {
    for (let i = 0; i < list.length; i += 1) {
      for (let j = i + 1; j < list.length; j += 1) {
        const a = list[i];
        const b = list[j];
        if (!dateRangesOverlap(a.effectiveStartDate, a.effectiveEndDate, b.effectiveStartDate, b.effectiveEndDate)) {
          continue;
        }
        const sharedDays = (a.workingDays || []).filter((day) => (b.workingDays || []).includes(day));
        if (!sharedDays.length) continue;
        if (!timeWindowsOverlap(a.startTime, a.endTime, b.startTime, b.endTime)) continue;
        conflicts.push({
          type: "overlapping_schedule",
          doctorId: a.doctorId?._id?.toString?.() || "",
          doctorName: a.doctorId?.name || "Clinician",
          hospitalId: a.hospitalId?._id?.toString?.() || "",
          hospitalName: a.hospitalId?.name || "",
          departmentName: a.departmentId?.name || "",
          sharedDays,
          scheduleA: {
            id: a._id.toString(),
            scheduleType: a.scheduleType,
            startTime: a.startTime,
            endTime: a.endTime,
          },
          scheduleB: {
            id: b._id.toString(),
            scheduleType: b.scheduleType,
            startTime: b.startTime,
            endTime: b.endTime,
          },
        });
      }
    }
  }
  return conflicts;
}

export async function generateDoctorAvailabilityRange({
  doctor,
  fromStr,
  toStr,
  timeZone = "Asia/Kolkata",
  includeEmptyDays = false,
}) {
  const doctorId = doctor._id || doctor;
  const hospitalId = doctor.hospital?._id || doctor.hospital || null;
  const startUtc = atMidnightUtc(fromStr);
  const endUtc = atMidnightUtc(toStr);
  const endExclusiveUtc = new Date(endUtc.valueOf() + 86400000);

  const [schedules, leaves, holidays, availabilityDocs, appointments] = await Promise.all([
    canQueryModel(DoctorSchedule, "find")
      ? DoctorSchedule.find({
        doctorId,
        status: "active",
        effectiveStartDate: { $lte: endUtc },
        $or: [{ effectiveEndDate: null }, { effectiveEndDate: { $gte: startUtc } }],
      }).sort({ startTime: 1 })
      : [],
    canQueryModel(DoctorLeave, "find")
      ? DoctorLeave.find({
        doctorId,
        status: "approved",
        startDate: { $lte: endUtc },
        endDate: { $gte: startUtc },
      }).sort({ startDate: 1 })
      : [],
    hospitalId && canQueryModel(HospitalHoliday, "find")
      ? HospitalHoliday.find({
        hospitalId,
        isActive: true,
        $or: [
          { date: { $gte: startUtc, $lte: endUtc } },
          { isRecurringAnnual: true },
        ],
      })
      : [],
    canQueryModel(DoctorAvailability, "find")
      ? DoctorAvailability.find({
        doctor: doctorId,
        date: { $gte: startUtc, $lte: endUtc },
      }).sort({ date: 1 })
      : [],
    canQueryModel(Appointment, "find")
      ? Appointment.find({
        doctor: doctorId,
        date: { $gte: startUtc, $lt: endExclusiveUtc },
        status: { $in: ACTIVE_BOOKING_STATUSES },
      }).select("date slot status")
      : [],
  ]);

  const availByDate = new Map(availabilityDocs.map((doc) => [toDateStr(doc.date), doc]));
  const bookedByDate = new Map();
  for (const appt of appointments) {
    const key = toDateStr(appt.date);
    if (!bookedByDate.has(key)) bookedByDate.set(key, new Set());
    bookedByDate.get(key).add(appt.slot);
  }

  const days = [];
  for (const dateStr of enumerateDates(fromStr, toStr)) {
    const matchingSchedules = schedules.filter((item) => doesScheduleCoverDate(item, dateStr));
    const holiday = holidays.find((item) => doesHolidayCoverDate(item, dateStr)) || null;
    const leavesForDate = leaves.filter((item) => doesLeaveCoverDate(item, dateStr));
    const availDoc = availByDate.get(dateStr) || null;
    const bookedSet = new Set(bookedByDate.get(dateStr) || []);
    if (availDoc?.slots?.length) {
      for (const s of availDoc.slots) {
        if (s.isBooked) bookedSet.add(s.startAt);
      }
    }

    if (!includeEmptyDays && matchingSchedules.length === 0 && !availDoc && !holiday && leavesForDate.length === 0) {
      continue;
    }

    const slotMap = new Map();
    for (const sch of matchingSchedules) {
      for (const generated of buildSlotsFromSchedule(sch)) {
        if (!slotMap.has(generated.startAt)) {
          slotMap.set(generated.startAt, { ...generated });
        }
      }
    }
    if (slotMap.size === 0 && availDoc?.slots?.length) {
      for (const legacySlot of availDoc.slots) {
        slotMap.set(legacySlot.startAt, {
          startAt: legacySlot.startAt,
          endTime: minutesToTime((timeToMinutes(legacySlot.startAt) ?? 0) + (doctor.averageConsultationMinutes || 15)),
          scheduleId: null,
          consultationFee: doctor.consultationFee ?? doctor.fees ?? 750,
          scheduleType: "regular",
          slotDuration: doctor.averageConsultationMinutes || 15,
        });
      }
    }

    const fullDayLeave = leavesForDate.find((item) => (
      (item.leaveType === "full_day" || item.leaveType === "emergency")
      && !(item.startTime && item.endTime)
    )) || null;

    const isHoliday = Boolean(holiday);
    const isBlockedByManualOverride = Boolean(availDoc?.isBlocked);
    const isBlocked = isHoliday || Boolean(fullDayLeave) || isBlockedByManualOverride;

    let blockReason = null;
    if (isHoliday) blockReason = `Hospital Holiday: ${holiday.name}`;
    else if (fullDayLeave) blockReason = `Doctor on ${fullDayLeave.leaveType.replace("_", " ")} (${fullDayLeave.reason})`;
    else if (isBlockedByManualOverride) blockReason = availDoc.blockReason || "Schedule blocked for this date";

    const slots = [...slotMap.values()]
      .sort((a, b) => a.startAt.localeCompare(b.startAt))
      .map((slotItem) => {
        const isPast = isPastSlot(dateStr, slotItem.startAt, timeZone);
        const alreadyBooked = bookedSet.has(slotItem.startAt);
        const matchingSchedule = matchingSchedules.find((s) => s._id?.toString?.() === slotItem.scheduleId);
        const blockedByLeave = leavesForDate.some((leave) => isSlotBlockedByLeave(
          leave,
          slotItem.startAt,
          matchingSchedule?.startTime,
          matchingSchedule?.endTime,
        ));

        let status = "available";
        if (isHoliday) status = "holiday";
        else if (blockedByLeave || fullDayLeave) status = "leave";
        else if (isBlockedByManualOverride) status = "blocked";
        else if (alreadyBooked) status = "booked";
        else if (isPast) status = "past";

        return {
          startAt: slotItem.startAt,
          endTime: slotItem.endTime,
          scheduleId: slotItem.scheduleId,
          scheduleType: slotItem.scheduleType,
          consultationFee: slotItem.consultationFee,
          slotDuration: slotItem.slotDuration,
          isBooked: status !== "available",
          status,
        };
      });

    days.push({
      date: atMidnightUtc(dateStr),
      dateStr,
      isBlocked,
      blockReason,
      holiday: holiday ? { id: holiday._id?.toString?.(), name: holiday.name, holidayType: holiday.holidayType } : null,
      leaves: leavesForDate.map((leave) => ({
        id: leave._id?.toString?.(),
        leaveType: leave.leaveType,
        halfDayPeriod: leave.halfDayPeriod,
        reason: leave.reason,
      })),
      schedules: matchingSchedules.map((sch) => ({
        id: sch._id?.toString?.(),
        scheduleType: sch.scheduleType,
        startTime: sch.startTime,
        endTime: sch.endTime,
        breakStartTime: sch.breakStartTime || "",
        breakEndTime: sch.breakEndTime || "",
        slotDuration: sch.slotDuration,
        consultationFee: sch.consultationFee,
      })),
      slots,
    });
  }

  return days;
}

export async function syncAvailabilityForLeaveOrHoliday({
  doctorIds = [],
  hospitalId = null,
  startDateStr,
  endDateStr,
  io = null,
}) {
  let targetDoctorIds = doctorIds.map((id) => id?.toString?.() || id).filter(Boolean);
  if (targetDoctorIds.length === 0 && hospitalId && canQueryModel(Doctor, "find")) {
    const docs = await Doctor.find({ hospital: hospitalId, isActive: true }).select("_id");
    targetDoctorIds = docs.map((d) => d._id.toString());
  }
  if (!targetDoctorIds.length) return;

  const dates = enumerateDates(startDateStr, endDateStr, 31).map((d) => atMidnightUtc(d));
  for (const doctorId of targetDoctorIds) {
    publishAvailabilityUpdate(io, doctorId, dates);
  }
}

export async function resolveBookingSlotContext({ doctor, dateStr, slot, timeZone = "Asia/Kolkata" }) {
  const dateUtc = atMidnightUtc(dateStr);

  if (canQueryModel(HospitalHoliday, "find") && (doctor.hospital?._id || doctor.hospital)) {
    const hospitalId = doctor.hospital?._id || doctor.hospital;
    const holidays = await HospitalHoliday.find({
      hospitalId,
      isActive: true,
      $or: [{ date: dateUtc }, { isRecurringAnnual: true }],
    });
    const holiday = holidays.find((item) => doesHolidayCoverDate(item, dateStr));
    if (holiday) {
      return {
        blocked: true,
        reason: `Appointments are unavailable on ${dateStr} due to hospital holiday: ${holiday.name}.`,
      };
    }
  }

  if (canQueryModel(DoctorLeave, "find")) {
    const leaves = await DoctorLeave.find({
      doctorId: doctor._id,
      status: "approved",
      startDate: { $lte: dateUtc },
      endDate: { $gte: dateUtc },
    });
    const blockingLeave = leaves
      .filter((leave) => doesLeaveCoverDate(leave, dateStr))
      .find((leave) => isSlotBlockedByLeave(leave, slot));
    if (blockingLeave) {
      return {
        blocked: true,
        reason: `Doctor is on approved ${blockingLeave.leaveType.replace("_", " ")} during this slot.`,
      };
    }
  }

  if (canQueryModel(DoctorSchedule, "find")) {
    const schedules = await DoctorSchedule.find({
      doctorId: doctor._id,
      status: "active",
      effectiveStartDate: { $lte: dateUtc },
      $or: [{ effectiveEndDate: null }, { effectiveEndDate: { $gte: dateUtc } }],
    });
    const matchingSchedules = schedules.filter((sch) => doesScheduleCoverDate(sch, dateStr));
    if (matchingSchedules.length > 0) {
      const generatedSlots = [];
      let matchedSlotMeta = null;
      for (const sch of matchingSchedules) {
        for (const item of buildSlotsFromSchedule(sch)) {
          generatedSlots.push(item);
          if (item.startAt === slot && !matchedSlotMeta) {
            matchedSlotMeta = item;
          }
        }
      }
      if (matchedSlotMeta && !isPastSlot(dateStr, slot, timeZone)) {
        return {
          blocked: false,
          hasActiveSchedule: true,
          matchedSlot: matchedSlotMeta,
          generatedSlots,
        };
      }
    }
  }

  return {
    blocked: false,
    hasActiveSchedule: false,
    matchedSlot: null,
    generatedSlots: [],
  };
}

export async function ensureMaterializedDayAvailability({ doctorId, date, generatedSlots = [] }) {
  if (!generatedSlots.length || !canQueryModel(DoctorAvailability, "findOne")) return;
  const uniqueSlots = [...new Map(generatedSlots.map((item) => [item.startAt, item])).values()]
    .sort((a, b) => a.startAt.localeCompare(b.startAt))
    .map((item) => ({ startAt: item.startAt, isBooked: false, appointment: null }));

  const existing = await DoctorAvailability.findOne({ doctor: doctorId, date });
  if (!existing) {
    try {
      await DoctorAvailability.create({
        doctor: doctorId,
        date,
        isBlocked: false,
        slots: uniqueSlots,
      });
    } catch (error) {
      if (error?.code !== 11000) throw error;
    }
    return;
  }

  if (existing.isBlocked) return;
  const existingStarts = new Set((existing.slots || []).map((s) => s.startAt));
  const missingSlots = uniqueSlots.filter((s) => !existingStarts.has(s.startAt));
  if (missingSlots.length > 0) {
    await DoctorAvailability.updateOne(
      { _id: existing._id },
      { $push: { slots: { $each: missingSlots } } },
    );
  }
}

export async function runWithOptionalTransaction(work) {
  const canStartSession = mongoose.connection.readyState === 1 && typeof mongoose.startSession === "function";
  if (!canStartSession) {
    return work(null);
  }

  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await work(session);
    });
    return result;
  } catch (error) {
    const message = String(error?.message || "");
    if (
      error?.code === 20
      || error?.codeName === "IllegalOperation"
      || message.includes("Transaction numbers are only allowed on a replica set")
      || message.includes("sessions are not supported")
    ) {
      return work(null);
    }
    throw error;
  } finally {
    await session.endSession();
  }
}

export function buildAlternativeSlotsFromDays(days, timeZone = "Asia/Kolkata", limit = 6) {
  return days
    .filter((day) => !day.isBlocked)
    .flatMap((day) => (day.slots || [])
      .filter((slot) => !slot.isBooked && !isPastSlot(day.date, slot.startAt, timeZone))
      .map((slot) => ({ date: day.dateStr || toDateStr(day.date), slot: slot.startAt })))
    .slice(0, limit);
}

export { hospitalClock };

export const SCHEDULE_TYPES = [
  { value: "regular", label: "Regular OPD" },
  { value: "opd", label: "OPD Clinic" },
  { value: "ipd", label: "IPD Rounds" },
  { value: "emergency", label: "Emergency Duty" },
  { value: "teleconsultation", label: "Teleconsultation" },
  { value: "visiting", label: "Visiting Consultant" },
];

export const SCHEDULE_TYPE_MAP = Object.fromEntries(
  SCHEDULE_TYPES.map((item) => [item.value, item.label]),
);

export const WORKING_DAYS = [
  { value: "monday", short: "Mon", label: "Monday" },
  { value: "tuesday", short: "Tue", label: "Tuesday" },
  { value: "wednesday", short: "Wed", label: "Wednesday" },
  { value: "thursday", short: "Thu", label: "Thursday" },
  { value: "friday", short: "Fri", label: "Friday" },
  { value: "saturday", short: "Sat", label: "Saturday" },
  { value: "sunday", short: "Sun", label: "Sunday" },
];

export const WORKING_DAY_SHORT_MAP = Object.fromEntries(
  WORKING_DAYS.map((item) => [item.value, item.short]),
);

export const SCHEDULE_STATUSES = [
  { value: "active", label: "Active" },
  { value: "inactive", label: "Inactive" },
  { value: "suspended", label: "Suspended" },
  { value: "expired", label: "Expired" },
];

export const SLOT_DURATIONS = [10, 15, 20, 30, 45, 60];

export const LEAVE_TYPES = [
  { value: "full_day", label: "Full-Day Leave" },
  { value: "half_day", label: "Half-Day Leave" },
  { value: "emergency", label: "Emergency Leave" },
];

export const LEAVE_TYPE_MAP = Object.fromEntries(
  LEAVE_TYPES.map((item) => [item.value, item.label]),
);

export const HALF_DAY_PERIODS = [
  { value: "morning", label: "Morning (Before 13:00)" },
  { value: "afternoon", label: "Afternoon (13:00 Onward)" },
];

export const HOLIDAY_TYPES = [
  { value: "public", label: "Public Holiday" },
  { value: "hospital", label: "Hospital Holiday" },
  { value: "emergency_closure", label: "Emergency Closure" },
  { value: "maintenance", label: "Facility Maintenance" },
];

export const HOLIDAY_TYPE_MAP = Object.fromEntries(
  HOLIDAY_TYPES.map((item) => [item.value, item.label]),
);

export const CALENDAR_CELL_STATUS = {
  available: { label: "Available", className: "sched-cell-available" },
  partially_booked: { label: "Partially booked", className: "sched-cell-partial" },
  fully_booked: { label: "Fully booked", className: "sched-cell-full" },
  on_leave: { label: "On leave", className: "sched-cell-leave" },
  half_day_leave: { label: "Half-day leave", className: "sched-cell-half-leave" },
  holiday: { label: "Holiday", className: "sched-cell-holiday" },
  blocked: { label: "Blocked", className: "sched-cell-blocked" },
  past: { label: "Past", className: "sched-cell-past" },
  off_duty: { label: "Off duty", className: "sched-cell-off" },
};

export function timeToMinutes(hhmm) {
  if (!hhmm || !/^\d{2}:\d{2}$/.test(hhmm)) return null;
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

export function previewSlotCount({ startTime, endTime, breakStartTime, breakEndTime, slotDuration }) {
  const s = timeToMinutes(startTime);
  const e = timeToMinutes(endTime);
  const duration = Number(slotDuration) || 15;
  if (s === null || e === null || e <= s || duration < 5) return 0;

  const bs = timeToMinutes(breakStartTime);
  const be = timeToMinutes(breakEndTime);
  const hasBreak = bs !== null && be !== null && be > bs;

  let count = 0;
  for (let cur = s; cur + duration <= e; cur += duration) {
    const slotEnd = cur + duration;
    if (hasBreak && cur < be && bs < slotEnd) continue;
    count += 1;
  }
  return count;
}

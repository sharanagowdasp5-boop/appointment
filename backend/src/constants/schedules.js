export const SCHEDULE_TYPES = Object.freeze([
  "regular",
  "opd",
  "ipd",
  "emergency",
  "teleconsultation",
  "visiting",
]);

export const SCHEDULE_TYPE_LABELS = Object.freeze({
  regular: "Regular OPD",
  opd: "OPD Clinic",
  ipd: "IPD Rounds",
  emergency: "Emergency Duty",
  teleconsultation: "Teleconsultation",
  visiting: "Visiting Consultant",
});

export const WORKING_DAYS = Object.freeze([
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
]);

export const WORKING_DAY_LABELS = Object.freeze({
  monday: "Monday",
  tuesday: "Tuesday",
  wednesday: "Wednesday",
  thursday: "Thursday",
  friday: "Friday",
  saturday: "Saturday",
  sunday: "Sunday",
});

export const WORKING_DAY_SHORT = Object.freeze({
  monday: "Mon",
  tuesday: "Tue",
  wednesday: "Wed",
  thursday: "Thu",
  friday: "Fri",
  saturday: "Sat",
  sunday: "Sun",
});

export const SCHEDULE_STATUSES = Object.freeze([
  "active",
  "inactive",
  "suspended",
  "expired",
]);

export const LEAVE_TYPES = Object.freeze([
  "full_day",
  "half_day",
  "emergency",
]);

export const LEAVE_TYPE_LABELS = Object.freeze({
  full_day: "Full-Day Leave",
  half_day: "Half-Day Leave",
  emergency: "Emergency Leave",
});

export const HALF_DAY_PERIODS = Object.freeze(["morning", "afternoon"]);

export const LEAVE_STATUSES = Object.freeze([
  "pending",
  "approved",
  "rejected",
  "cancelled",
]);

export const HOLIDAY_TYPES = Object.freeze([
  "public",
  "hospital",
  "emergency_closure",
  "maintenance",
]);

export const HOLIDAY_TYPE_LABELS = Object.freeze({
  public: "Public Holiday",
  hospital: "Hospital Holiday",
  emergency_closure: "Emergency Closure",
  maintenance: "Facility Maintenance",
});

export const SLOT_DURATIONS = Object.freeze([10, 15, 20, 30, 45, 60]);

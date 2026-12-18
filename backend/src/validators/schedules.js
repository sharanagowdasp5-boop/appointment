import { z } from "zod";
import {
  HALF_DAY_PERIODS,
  HOLIDAY_TYPES,
  LEAVE_STATUSES,
  LEAVE_TYPES,
  SCHEDULE_STATUSES,
  SCHEDULE_TYPES,
  WORKING_DAYS,
} from "../constants/schedules.js";

const objectIdRegex = /^[a-f\d]{24}$/i;
const timeRegex = /^([01]\d|2[0-3]):[0-5]\d$/;

export const calendarDaySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}, "Enter a valid YYYY-MM-DD calendar date.");

const toMinutes = (hhmm) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

const baseScheduleObject = z.object({
  hospitalId: z.string().regex(objectIdRegex, "Select a valid hospital.").optional(),
  departmentId: z.string().regex(objectIdRegex, "Select a valid department."),
  doctorId: z.string().regex(objectIdRegex, "Select a valid doctor."),
  scheduleType: z.enum(SCHEDULE_TYPES).default("regular"),
  workingDays: z.array(z.enum(WORKING_DAYS)).min(1, "Select at least one working day."),
  startTime: z.string().regex(timeRegex, "Start time must be in HH:MM format."),
  endTime: z.string().regex(timeRegex, "End time must be in HH:MM format."),
  breakStartTime: z.union([z.string().regex(timeRegex, "Break start time must be HH:MM."), z.literal("")]).optional().default(""),
  breakEndTime: z.union([z.string().regex(timeRegex, "Break end time must be HH:MM."), z.literal("")]).optional().default(""),
  slotDuration: z.coerce.number().int().min(5).max(120).default(15),
  consultationFee: z.coerce.number().min(0).max(100000),
  effectiveStartDate: calendarDaySchema,
  effectiveEndDate: z.union([calendarDaySchema, z.literal(""), z.null()]).optional().transform((val) => (val ? val : null)),
  status: z.enum(SCHEDULE_STATUSES).default("active"),
  notes: z.string().trim().max(500).optional().default(""),
}).strict();

function validateScheduleRefinements(data, ctx) {
  if (data.startTime && data.endTime && toMinutes(data.endTime) <= toMinutes(data.startTime)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["endTime"],
      message: "End time must be after start time.",
    });
  }
  const hasBreakStart = Boolean(data.breakStartTime);
  const hasBreakEnd = Boolean(data.breakEndTime);
  if (hasBreakStart !== hasBreakEnd) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["breakEndTime"],
      message: "Provide both break start and break end times, or leave both empty.",
    });
  } else if (hasBreakStart && hasBreakEnd) {
    const bs = toMinutes(data.breakStartTime);
    const be = toMinutes(data.breakEndTime);
    if (be <= bs) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["breakEndTime"],
        message: "Break end time must be after break start time.",
      });
    }
    if (data.startTime && data.endTime) {
      const s = toMinutes(data.startTime);
      const e = toMinutes(data.endTime);
      if (bs < s || be > e) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["breakStartTime"],
          message: "Break window must fall within working hours.",
        });
      }
    }
  }
  if (data.effectiveStartDate && data.effectiveEndDate && data.effectiveEndDate < data.effectiveStartDate) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["effectiveEndDate"],
      message: "Effective end date must be on or after the effective start date.",
    });
  }
}

export const createScheduleSchema = baseScheduleObject.superRefine(validateScheduleRefinements);

export const updateScheduleSchema = baseScheduleObject.partial().strict().superRefine(validateScheduleRefinements);

export const updateScheduleStatusSchema = z.object({
  status: z.enum(SCHEDULE_STATUSES),
}).strict();

export const createLeaveSchema = z.object({
  hospitalId: z.string().regex(objectIdRegex).optional(),
  doctorId: z.string().regex(objectIdRegex).optional(),
  leaveType: z.enum(LEAVE_TYPES).default("full_day"),
  halfDayPeriod: z.enum(HALF_DAY_PERIODS).nullable().optional().default(null),
  startDate: calendarDaySchema,
  endDate: calendarDaySchema,
  startTime: z.union([z.string().regex(timeRegex), z.literal("")]).optional().default(""),
  endTime: z.union([z.string().regex(timeRegex), z.literal("")]).optional().default(""),
  reason: z.string().trim().min(3, "Provide a brief leave reason.").max(1000),
}).strict().superRefine((data, ctx) => {
  if (data.endDate < data.startDate) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["endDate"],
      message: "End date must be on or after start date.",
    });
  }
  if (data.leaveType === "half_day" && !data.halfDayPeriod && !(data.startTime && data.endTime)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["halfDayPeriod"],
      message: "Select morning or afternoon for half-day leave.",
    });
  }
  if ((data.startTime && !data.endTime) || (!data.startTime && data.endTime)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["endTime"],
      message: "Provide both start time and end time for custom time leave.",
    });
  }
  if (data.startTime && data.endTime && toMinutes(data.endTime) <= toMinutes(data.startTime)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["endTime"],
      message: "Leave end time must be after start time.",
    });
  }
});

export const reviewLeaveSchema = z.object({
  status: z.enum(["approved", "rejected"]),
  reviewNote: z.string().trim().max(500).optional().default(""),
}).strict();

export const createHolidaySchema = z.object({
  hospitalId: z.string().regex(objectIdRegex).optional(),
  name: z.string().trim().min(2, "Holiday name is required.").max(120),
  date: calendarDaySchema,
  holidayType: z.enum(HOLIDAY_TYPES).default("hospital"),
  description: z.string().trim().max(500).optional().default(""),
  isRecurringAnnual: z.boolean().optional().default(false),
}).strict();

export const slotsQuerySchema = z.object({
  doctorId: z.string().regex(objectIdRegex, "A valid doctor ID is required."),
  date: calendarDaySchema.optional(),
  from: calendarDaySchema.optional(),
  to: calendarDaySchema.optional(),
}).refine((q) => q.date || (q.from && q.to), {
  message: "Provide either date or from/to query parameters.",
});

export const calendarQuerySchema = z.object({
  view: z.enum(["daily", "weekly", "monthly"]).default("weekly"),
  date: calendarDaySchema.optional(),
  hospitalId: z.string().regex(objectIdRegex).optional(),
  departmentId: z.string().regex(objectIdRegex).optional(),
  doctorId: z.string().regex(objectIdRegex).optional(),
});

export const leaveStatusFilterSchema = z.enum(LEAVE_STATUSES);

import { Router } from "express";
import { asyncHandler, authorize, requireAuth, validate } from "../middleware/index.js";
import {
  cancelLeave,
  createHoliday,
  createLeave,
  createSchedule,
  deleteHoliday,
  deleteSchedule,
  getAvailableSlots,
  getBookingOptions,
  getScheduleCalendar,
  getScheduleConflicts,
  getScheduleDashboard,
  listHolidays,
  listLeaves,
  listSchedules,
  reviewLeave,
  updateSchedule,
  updateScheduleStatus,
} from "../controllers/schedules.js";
import {
  calendarQuerySchema,
  createHolidaySchema,
  createLeaveSchema,
  createScheduleSchema,
  reviewLeaveSchema,
  slotsQuerySchema,
  updateScheduleSchema,
  updateScheduleStatusSchema,
} from "../validators/schedules.js";

const router = Router();
const adminRoles = ["super_admin", "admin", "staff_admin", "hospital_admin"];
const viewRoles = [...adminRoles, "doctor"];

// Public / Patient booking endpoints
router.get("/booking-options", asyncHandler(getBookingOptions));
router.get("/slots", validate(slotsQuerySchema, "query"), asyncHandler(getAvailableSlots));

// Authenticated schedule, leave, and holiday routes
router.use(requireAuth);

router.get("/dashboard", authorize(...viewRoles), asyncHandler(getScheduleDashboard));
router.get("/calendar", authorize(...viewRoles), validate(calendarQuerySchema, "query"), asyncHandler(getScheduleCalendar));
router.get("/conflicts", authorize(...adminRoles), asyncHandler(getScheduleConflicts));

// Leave management
router.get("/leaves", authorize(...viewRoles), asyncHandler(listLeaves));
router.post("/leaves", authorize(...viewRoles), validate(createLeaveSchema), asyncHandler(createLeave));
router.patch("/leaves/:id/review", authorize(...adminRoles), validate(reviewLeaveSchema), asyncHandler(reviewLeave));
router.patch("/leaves/:id/cancel", authorize(...viewRoles), asyncHandler(cancelLeave));

// Holiday management
router.get("/holidays", authorize(...viewRoles), asyncHandler(listHolidays));
router.post("/holidays", authorize(...adminRoles), validate(createHolidaySchema), asyncHandler(createHoliday));
router.delete("/holidays/:id", authorize(...adminRoles), asyncHandler(deleteHoliday));

// Schedule CRUD
router.get("/", authorize(...viewRoles), asyncHandler(listSchedules));
router.post("/", authorize(...adminRoles), validate(createScheduleSchema), asyncHandler(createSchedule));
router.patch("/:id", authorize(...adminRoles), validate(updateScheduleSchema), asyncHandler(updateSchedule));
router.patch("/:id/status", authorize(...adminRoles), validate(updateScheduleStatusSchema), asyncHandler(updateScheduleStatus));
router.delete("/:id", authorize(...adminRoles), asyncHandler(deleteSchedule));

export default router;

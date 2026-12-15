import { Router } from "express";
import {
  approveBooking,
  cancelMyBooking,
  changeBookingStatus,
  confirmAdmission,
  createBooking,
  createRoom,
  dischargeAdmission,
  getPatientHospital,
  getRoomTypeOptions,
  listMyBookings,
  listPatientHospitals,
  listRooms,
  listStaffBookings,
  updateRoom,
  uploadRoomImageHandler,
} from "../controllers/admissions.js";
import { asyncHandler, authorize, requireAuth, requirePatient, validate } from "../middleware/index.js";
import { requirePermission } from "../helpers/permissions.js";
import { receiveRoomImage } from "../services/doctor-images.js";
import {
  bookingListSchema,
  bookingStatusSchema,
  createAdmissionBookingSchema,
  createRoomSchema,
  hospitalSearchSchema,
  roomListSchema,
  updateRoomSchema,
} from "../validators/admissions.js";

const router = Router();
const staffRoles = ["staff_admin", "admin", "super_admin", "hospital_admin", "receptionist"];
const adminRoles = ["staff_admin", "admin", "super_admin", "hospital_admin"];

router.get("/hospitals", validate(hospitalSearchSchema, "query"), asyncHandler(listPatientHospitals));
router.get("/hospitals/:id", asyncHandler(getPatientHospital));
router.get("/room-types", asyncHandler(getRoomTypeOptions));

router.get("/rooms", requireAuth, authorize(...staffRoles), requirePermission("rooms.view", ["hospital_admin"]), validate(roomListSchema, "query"), asyncHandler(listRooms));
router.post("/rooms", requireAuth, authorize(...adminRoles), requirePermission("rooms.create", ["hospital_admin"]), validate(createRoomSchema), asyncHandler(createRoom));
router.patch("/rooms/:id", requireAuth, authorize(...adminRoles), requirePermission("rooms.edit", ["hospital_admin"]), validate(updateRoomSchema), asyncHandler(updateRoom));
router.post("/rooms/:id/image", requireAuth, authorize(...adminRoles), requirePermission("rooms.edit", ["hospital_admin"]), receiveRoomImage, asyncHandler(uploadRoomImageHandler));

router.get("/bookings/me", requireAuth, requirePatient, asyncHandler(listMyBookings));
router.post("/bookings", requireAuth, requirePatient, validate(createAdmissionBookingSchema), asyncHandler(createBooking));
router.patch("/bookings/:id/cancel", requireAuth, requirePatient, asyncHandler(cancelMyBooking));
router.get("/bookings", requireAuth, authorize(...staffRoles, "nurse"), requirePermission("admissions.view", ["hospital_admin", "nurse"]), validate(bookingListSchema, "query"), asyncHandler(listStaffBookings));
router.patch("/bookings/:id/status", requireAuth, authorize(...staffRoles, "nurse"), requirePermission("admissions.edit", ["hospital_admin", "nurse"]), validate(bookingStatusSchema), asyncHandler(changeBookingStatus));
router.post("/bookings/:id/approve", requireAuth, authorize(...staffRoles, "nurse"), requirePermission("admissions.approve", ["hospital_admin", "nurse"]), asyncHandler(approveBooking));
router.post("/bookings/:id/confirm", requireAuth, authorize(...staffRoles, "nurse"), requirePermission("admissions.edit", ["hospital_admin", "nurse"]), asyncHandler(confirmAdmission));
router.post("/bookings/:id/discharge", requireAuth, authorize(...staffRoles, "nurse"), requirePermission("admissions.edit", ["hospital_admin", "nurse"]), asyncHandler(dischargeAdmission));

export default router;

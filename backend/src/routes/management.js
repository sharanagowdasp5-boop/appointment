import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import mongoose from "mongoose";
import { z } from "zod";
import { AuditLog, User } from "../models/index.js";
import { AppError, asyncHandler, authorize, requireAuth, validate } from "../middleware/index.js";
import { isValidSamplePassword, SAMPLE_PASSWORD_MESSAGE, seedRaichurSampleNetwork } from "../services/raichur-seed.js";
import { canAccessAdminRoute } from "../helpers/role-access.js";
import { getAdminRoutePermission } from "../constants/permissions.js";
import { userHasPermission } from "../helpers/permissions.js";
import { doctorsRouter, hospitalsRouter } from "./doctors.js";
import { receiveDepartmentImage, receiveDoctorImage, receiveHospitalImage } from "../services/doctor-images.js";
import { receiveHospitalDocument, receiveHospitalMedia } from "../services/hospital-files.js";
import { buildBedAvailabilitySnapshot } from "../services/bed-availability.js";
import { managementHandler1, managementHandler2, managementHandler3, managementHandler4, managementHandler5, managementHandler6, managementHandler8, managementHandler9, managementHandler10, managementHandler11, managementHandler14, managementHandler15, managementHandler16, managementHandler17, managementHandler18, managementHandler19, managementHandler20, managementHandler21, managementHandler22, managementHandler23, managementHandler24, managementHandler25, managementHandler26, managementHandler27, managementHandler28, managementHandler29, managementHandler30, managementHandler31, managementHandler32, managementHandler33, managementHandler34, managementHandler35, managementHandler36, managementHandler37, managementHandler38, managementHandler39, managementHandler40, managementHandler41, managementHandler42, managementHandler43, managementHandler44, managementHandler45, managementHandler46, managementHandler47 } from "../controllers/management.js";
import {
  activateHospital,
  approveHospital,
  createRegisteredHospital,
  deleteHospitalDocument,
  downloadHospitalDocument,
  getHospitalDetails,
  inviteHospitalAdmin,
  listRegisteredHospitals,
  rejectHospital,
  resendHospitalAdminInvite,
  submitHospitalForVerification,
  suspendHospital,
  updateRegisteredHospital,
  uploadHospitalCoverImage,
  uploadHospitalDocument,
  uploadHospitalLogo,
} from "../controllers/hospitals-registration.js";
import { getStaffPermissionOverride, listRolePermissionPolicies, updateRolePermissionPolicy, updateStaffPermissionOverride } from "../controllers/permissions.js";
import { createPatientSchema, hospitalAddressSchema, hospitalDecisionSchema, hospitalListQuerySchema, hospitalLocationSchema, inviteHospitalAdminSchema, managementRequestSchema1, managementRequestSchema2, managementRequestSchema3, managementRequestSchema4, managementRequestSchema5, managementRequestSchema6, managementRequestSchema7, managementRequestSchema8, managementRequestSchema9, managementRequestSchema10, managementRequestSchema11, managementRequestSchema12, managementRequestSchema13, managementRequestSchema14, managementRequestSchema15, patientAddressSchema, patientDetailsSchema, socialLinksSchema, socialUrlSchema, timeZoneSchema, updatePatientSchema } from "../validators/management.js";
import { bedInventoryInputSchema } from "../validators/bed-availability.js";
import { rolePermissionPolicySchema, userPermissionOverrideSchema } from "../validators/permissions.js";

export const departmentRouter = Router();
departmentRouter.get("/", asyncHandler(managementHandler1));

export const specializationRouter = Router();
specializationRouter.get("/", asyncHandler(managementHandler2));

export const adminRouter = Router();
adminRouter.use(requireAuth);
adminRouter.use((request, response, next) => {
  if (!canAccessAdminRoute(request.user, request.method, request.path)) {
    return next(new AppError(403, "You don’t have permission to access this admin feature."));
  }
  return next();
});
adminRouter.use(asyncHandler(async (request, _response, next) => {
  const permission = getAdminRoutePermission(request.method, request.path);
  if (!permission || !await userHasPermission(request.user, permission)) {
    throw new AppError(403, "You don’t have permission to access this admin feature.");
  }
  return next();
}));

adminRouter.get("/permission-policies", authorize("staff_admin", "admin", "super_admin"), asyncHandler(listRolePermissionPolicies));
adminRouter.put("/permission-policies/:role", authorize("staff_admin", "admin", "super_admin"), validate(rolePermissionPolicySchema), asyncHandler(updateRolePermissionPolicy));
adminRouter.get("/users/:id/permissions", asyncHandler(getStaffPermissionOverride));
adminRouter.put("/users/:id/permissions", validate(userPermissionOverrideSchema), asyncHandler(updateStaffPermissionOverride));

adminRouter.get("/queues/live", asyncHandler(managementHandler3));

adminRouter.get("/payments", asyncHandler(managementHandler4));

adminRouter.patch("/payments/:id/cash-collected", authorize("receptionist", "staff_admin", "admin", "super_admin", "hospital_admin"), asyncHandler(managementHandler5));

adminRouter.get("/medical-records/overview", authorize("staff_admin", "admin", "super_admin", "hospital_admin"), asyncHandler(managementHandler6));

adminRouter.get("/hospitals", validate(hospitalListQuerySchema, "query"), asyncHandler(listRegisteredHospitals));

adminRouter.get("/hospitals/:id", asyncHandler(getHospitalDetails));

adminRouter.get("/departments", asyncHandler(managementHandler38));

adminRouter.get("/bed-availability", asyncHandler(managementHandler8));

adminRouter.get("/specializations", asyncHandler(managementHandler9));

adminRouter.post("/specializations", validate(managementRequestSchema1), asyncHandler(managementHandler10));

adminRouter.patch("/specializations/:id", validate(managementRequestSchema2), asyncHandler(managementHandler11));

adminRouter.post("/hospitals", authorize("staff_admin", "admin", "super_admin"), validate(managementRequestSchema3), asyncHandler(createRegisteredHospital));

adminRouter.patch("/hospitals/:id", validate(managementRequestSchema4), asyncHandler(updateRegisteredHospital));

adminRouter.post("/hospitals/:id/image", receiveHospitalImage, asyncHandler(managementHandler39));

adminRouter.post("/hospitals/:id/logo", authorize("staff_admin", "admin", "super_admin"), receiveHospitalMedia("logo"), asyncHandler(uploadHospitalLogo));

adminRouter.post("/hospitals/:id/cover-image", authorize("staff_admin", "admin", "super_admin"), receiveHospitalMedia("cover image"), asyncHandler(uploadHospitalCoverImage));

adminRouter.post("/hospitals/:id/gallery", receiveHospitalImage, asyncHandler(managementHandler43));

adminRouter.post("/hospitals/:id/documents", authorize("staff_admin", "admin", "super_admin"), receiveHospitalDocument, asyncHandler(uploadHospitalDocument));

adminRouter.get("/hospitals/:id/documents/:docId", authorize("staff_admin", "admin", "super_admin"), asyncHandler(downloadHospitalDocument));

adminRouter.delete("/hospitals/:id/documents/:docId", authorize("staff_admin", "admin", "super_admin"), asyncHandler(deleteHospitalDocument));

adminRouter.post("/hospitals/:id/submit", authorize("staff_admin", "admin", "super_admin"), asyncHandler(submitHospitalForVerification));

adminRouter.post("/hospitals/:id/approve", authorize("staff_admin", "admin", "super_admin"), validate(hospitalDecisionSchema), asyncHandler(approveHospital));

adminRouter.post("/hospitals/:id/reject", authorize("staff_admin", "admin", "super_admin"), validate(hospitalDecisionSchema), asyncHandler(rejectHospital));

adminRouter.post("/hospitals/:id/suspend", authorize("staff_admin", "admin", "super_admin"), validate(hospitalDecisionSchema), asyncHandler(suspendHospital));

adminRouter.post("/hospitals/:id/activate", authorize("staff_admin", "admin", "super_admin"), asyncHandler(activateHospital));

adminRouter.post("/hospitals/:id/invite-admin", authorize("staff_admin", "admin", "super_admin"), validate(inviteHospitalAdminSchema), asyncHandler(inviteHospitalAdmin));

adminRouter.post("/hospitals/:id/admins/:userId/resend-invite", authorize("staff_admin", "admin", "super_admin"), asyncHandler(resendHospitalAdminInvite));

adminRouter.delete("/hospitals/:id", authorize("staff_admin", "admin", "super_admin"), asyncHandler(managementHandler44));

adminRouter.patch("/hospitals/:id/beds", validate(bedInventoryInputSchema), asyncHandler(managementHandler14));

adminRouter.post("/departments", validate(managementRequestSchema5), asyncHandler(managementHandler15));

adminRouter.patch("/departments/:id", validate(managementRequestSchema6), asyncHandler(managementHandler16));

adminRouter.post("/departments/:id/image", receiveDepartmentImage, asyncHandler(managementHandler40));

adminRouter.delete("/departments/:id", asyncHandler(managementHandler41));

adminRouter.get("/analytics", asyncHandler(managementHandler17));

adminRouter.get("/users", asyncHandler(managementHandler18));

adminRouter.get("/audit-logs", asyncHandler(managementHandler45));

adminRouter.post("/receptionists", validate(managementRequestSchema7), asyncHandler(managementHandler19));

adminRouter.post("/nurses", validate(managementRequestSchema7), asyncHandler(managementHandler47));

adminRouter.post("/hospital-admins", authorize("staff_admin", "admin", "super_admin"), validate(managementRequestSchema8), asyncHandler(managementHandler20));

adminRouter.patch("/receptionists/:id/hospital", validate(managementRequestSchema9), asyncHandler(managementHandler21));

adminRouter.get("/patients/export.csv", asyncHandler(managementHandler22));

adminRouter.get("/patients", asyncHandler(managementHandler23));

adminRouter.post("/patients", validate(createPatientSchema), asyncHandler(managementHandler24));

adminRouter.get("/patients/:id", asyncHandler(managementHandler25));

adminRouter.patch("/patients/:id", validate(updatePatientSchema), asyncHandler(managementHandler26));

adminRouter.get("/newsletter", asyncHandler(managementHandler27));

adminRouter.patch("/users/:id/status", validate(managementRequestSchema10), asyncHandler(managementHandler28));

adminRouter.patch("/users/:id/unlock", authorize("staff_admin", "admin", "super_admin"), asyncHandler(managementHandler46));

adminRouter.get("/appointments", asyncHandler(managementHandler29));

adminRouter.get("/appointments/export.csv", asyncHandler(managementHandler30));

adminRouter.patch("/appointments/:id/status", validate(managementRequestSchema11), asyncHandler(managementHandler31));

adminRouter.patch("/appointments/:id/reschedule", validate(managementRequestSchema12), asyncHandler(managementHandler32));

adminRouter.get("/doctors", asyncHandler(managementHandler33));

adminRouter.post("/doctors/:id/image", authorize("staff_admin", "admin", "super_admin", "hospital_admin"), receiveDoctorImage, asyncHandler(managementHandler34));

adminRouter.post("/doctors", validate(managementRequestSchema13), asyncHandler(managementHandler35));

adminRouter.patch("/doctors/:id/approval", validate(managementRequestSchema14), asyncHandler(managementHandler36));

adminRouter.patch("/doctors/:id", validate(managementRequestSchema15), asyncHandler(managementHandler37));
adminRouter.delete("/doctors/:id", asyncHandler(managementHandler42));

const seedSampleNetworkLimit = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-7",
  legacyHeaders: false,
});

const seedSampleNetworkSchema = z.object({
  password: z.string()
    .min(12, SAMPLE_PASSWORD_MESSAGE)
    .max(128, "Password must be 128 characters or fewer.")
    .refine(isValidSamplePassword, SAMPLE_PASSWORD_MESSAGE),
  confirm: z.literal(true, { message: "Confirm before loading sample hospitals and accounts." }),
}).strict();

adminRouter.post(
  "/seed-sample-network",
  authorize("staff_admin", "admin", "super_admin"),
  seedSampleNetworkLimit,
  validate(seedSampleNetworkSchema),
  asyncHandler(async (request, response) => {
    if (mongoose.connection.readyState !== 1 && !User.findOne?.mock) {
      throw new AppError(503, "Database connection is required before loading sample records.");
    }
    let result;
    try {
      result = await seedRaichurSampleNetwork({ initialPassword: request.body.password });
    } catch (error) {
      if (error instanceof Error && error.message.includes("already exists with role")) {
        throw new AppError(409, error.message);
      }
      throw error;
    }
    if (mongoose.connection.readyState === 1 || AuditLog.create?.mock) {
      await AuditLog.create({
        actor: request.user._id,
        action: "admin.sample_network_seeded",
        resourceType: "Hospital",
        metadata: { dataset: "raichur-sample-network", summary: result.summary },
      });
    }
    return response.status(201).json({
      success: true,
      message: "Raichur sample hospitals and user accounts are ready.",
      ...result,
    });
  }),
);

export { doctorsRouter, hospitalsRouter };

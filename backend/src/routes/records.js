import { Router } from "express";
import multer from "multer";
import { AppError, asyncHandler, authorize, requireAuth, validate } from "../middleware/index.js";
import { logRecordAccess, recordsHandler1, recordsHandler2, recordsHandler3, recordsHandler4, recordsHandler5, recordsHandler6, recordsHandler7, recordsHandler8, recordsHandler9 } from "../controllers/records.js";
import { createRecordSchema, recordsRequestSchema1, recordsRequestSchema2 } from "../validators/records.js";

const router = Router();



const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_request, file, callback) => {
    if (!["application/pdf", "image/jpeg", "image/png"].includes(file.mimetype)) {
      return callback(new AppError(400, "Only PDF, JPEG, and PNG files are supported."));
    }
    return callback(null, true);
  },
});

function receiveMedicalUpload(request, response, next) {
  upload.single("file")(request, response, (error) => {
    if (!error) return next();
    const reasonCode = error.code === "LIMIT_FILE_SIZE" ? "file_too_large" : error instanceof AppError ? "unsupported_file_type" : "multipart_upload_failed";
    logRecordAccess(request, "upload-failed", { patient: request.patient?._id, reasonCode })
      .then(() => next(error))
      .catch(next);
  });
}

router.use(requireAuth);

router.get("/", asyncHandler(recordsHandler1));

router.get("/share-options", authorize("patient"), asyncHandler(recordsHandler2));



router.post("/", authorize("patient", "doctor", "staff_admin", "admin", "super_admin", "hospital_admin"), validate(createRecordSchema), asyncHandler(recordsHandler3));

router.patch("/:id/share", authorize("patient"), validate(recordsRequestSchema1), asyncHandler(recordsHandler4));





router.get("/:id/download", asyncHandler(recordsHandler5));
router.get("/:id/preview", asyncHandler(recordsHandler6));

router.delete("/:id", authorize("patient"), asyncHandler(recordsHandler7));

router.post("/upload", authorize("patient", "doctor"), receiveMedicalUpload, asyncHandler(recordsHandler8));

export default router;

export const reviewsRouter = Router();
reviewsRouter.post("/", requireAuth, authorize("patient"), validate(recordsRequestSchema2), asyncHandler(recordsHandler9));

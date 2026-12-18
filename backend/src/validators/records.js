import { z } from "zod";

export const fileCategories = ["note", "prescription", "medical-history", "lab-result", "scan-report", "allergy", "medication", "treatment", "surgery", "discharge-summary", "document", "other"];
export const patientEntryTypes = ["medical-history", "allergy", "medication", "treatment", "surgery", "lab-result", "scan-report", "discharge-summary"];

const uploadMetadataFields = {
  title: z.string().trim().min(2).max(160).optional(),
  category: z.enum(fileCategories).default("document"),
  description: z.string().trim().max(10000).optional(),
  recordDate: z.coerce.date().optional(),
};

export const doctorUploadMetadataSchema = z.object({
  appointmentId: z.string().regex(/^[a-f\d]{24}$/i),
  ...uploadMetadataFields,
});
export const patientUploadMetadataSchema = z.object(uploadMetadataFields);

export const createRecordSchema = z.object({
  appointmentId: z.string().regex(/^[a-f\d]{24}$/i).optional(),
  recordType: z.enum(["note", "prescription", ...patientEntryTypes]),
  title: z.string().trim().min(2).max(160),
  content: z.string().trim().min(1).max(10000),
  category: z.enum(fileCategories).optional(),
  recordDate: z.coerce.date().optional(),
});
export const recordsRequestSchema1 = z.object({
  doctorId: z.string().regex(/^[a-f\d]{24}$/i),
  consent: z.boolean(),
});

export const recordsRequestSchema2 = z.object({
  appointmentId: z.string().regex(/^[a-f\d]{24}$/i),
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().max(1000).optional(),
});

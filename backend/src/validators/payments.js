import { z } from "zod";

export const paymentIdSchema = z.string().regex(/^[a-f\d]{24}$/i);

export const paymentOrderSchema = z.object({ appointmentId: z.string().regex(/^[a-f\d]{24}$/i) }).strict();
export const paymentsRequestSchema1 = z.object({
  appointmentId: z.string().regex(/^[a-f\d]{24}$/i),
  razorpay_order_id: z.string().min(1).max(100),
  razorpay_payment_id: z.string().min(1).max(100),
  razorpay_signature: z.string().regex(/^[a-f\d]{64}$/i),
}).strict();

export const paymentsRequestSchema2 = z.object({
  appointmentId: z.string().regex(/^[a-f\d]{24}$/i),
  razorpay_order_id: z.string().min(1).max(100),
  razorpay_payment_id: z.string().min(1).max(100),
  reason: z.string().trim().max(300).optional(),
}).strict();

export const paymentsRequestSchema3 = z.object({
  reason: z.string().trim().min(2).max(300),
}).strict();

export const paymentsRequestSchema4 = z.object({
  reason: z.string().trim().min(2).max(300),
}).strict();

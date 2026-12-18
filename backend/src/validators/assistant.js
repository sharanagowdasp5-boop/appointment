import { z } from "zod";

export const assistantRequestSchema1 = z.object({ message: z.string().trim().min(1).max(1200) });

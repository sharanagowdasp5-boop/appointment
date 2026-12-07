import { z } from "zod";

const bedCountSchema = z.number().int().min(0).max(100000);

export const bedInventoryInputSchema = z.object({
  totalBeds: bedCountSchema,
  occupiedBeds: bedCountSchema,
  icuTotalBeds: bedCountSchema,
  icuOccupiedBeds: bedCountSchema,
  emergencyTotalBeds: bedCountSchema,
  emergencyOccupiedBeds: bedCountSchema,
}).strict().superRefine((inventory, context) => {
  const constraints = [
    ["occupiedBeds", inventory.totalBeds, "Occupied beds cannot exceed total beds."],
    ["icuTotalBeds", inventory.totalBeds, "ICU beds cannot exceed total beds."],
    ["icuOccupiedBeds", inventory.icuTotalBeds, "Occupied ICU beds cannot exceed total ICU beds."],
    ["icuOccupiedBeds", inventory.occupiedBeds, "Occupied ICU beds cannot exceed total occupied beds."],
    ["emergencyTotalBeds", inventory.totalBeds, "Emergency beds cannot exceed total beds."],
    ["emergencyOccupiedBeds", inventory.emergencyTotalBeds, "Occupied emergency beds cannot exceed total emergency beds."],
    ["emergencyOccupiedBeds", inventory.occupiedBeds, "Occupied emergency beds cannot exceed total occupied beds."],
  ];

  for (const [field, maximum, message] of constraints) {
    if (inventory[field] > maximum) context.addIssue({ code: "custom", path: [field], message });
  }
});

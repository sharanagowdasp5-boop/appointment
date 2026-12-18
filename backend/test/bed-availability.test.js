import test from "node:test";
import assert from "node:assert/strict";
import { buildBedAvailabilitySnapshot } from "../src/services/bed-availability.js";
import { bedInventoryInputSchema } from "../src/validators/bed-availability.js";

const validInventory = {
  totalBeds: 100,
  occupiedBeds: 70,
  icuTotalBeds: 10,
  icuOccupiedBeds: 8,
  emergencyTotalBeds: 12,
  emergencyOccupiedBeds: 6,
};

test("bed inventory accepts consistent counts and rejects impossible occupancy", () => {
  assert.equal(bedInventoryInputSchema.safeParse(validInventory).success, true);
  assert.equal(bedInventoryInputSchema.safeParse({ ...validInventory, occupiedBeds: 101 }).success, false);
  assert.equal(bedInventoryInputSchema.safeParse({ ...validInventory, icuOccupiedBeds: 11 }).success, false);
  assert.equal(bedInventoryInputSchema.safeParse({ ...validInventory, totalBeds: 2 }).success, false);
  assert.equal(bedInventoryInputSchema.safeParse({ ...validInventory, totalBeds: 2.5 }).success, false);
});

test("bed availability totals are derived from configured hospital records only", () => {
  const snapshot = buildBedAvailabilitySnapshot([
    { _id: "hospital-a", name: "North Hospital", bedInventory: validInventory },
    { _id: "hospital-b", name: "South Hospital" },
    { _id: "hospital-c", name: "West Hospital", bedInventory: {
      totalBeds: 50,
      occupiedBeds: 20,
      icuTotalBeds: 5,
      icuOccupiedBeds: 2,
      emergencyTotalBeds: 8,
      emergencyOccupiedBeds: 3,
    } },
  ]);

  assert.equal(snapshot.summary.hospitalCount, 3);
  assert.equal(snapshot.summary.configuredHospitalCount, 2);
  assert.equal(snapshot.summary.totalBeds, 150);
  assert.equal(snapshot.summary.occupiedBeds, 90);
  assert.equal(snapshot.summary.availableBeds, 60);
  assert.equal(snapshot.summary.icuAvailableBeds, 5);
  assert.equal(snapshot.summary.emergencyAvailableBeds, 11);
  assert.equal(snapshot.hospitals[1].configured, false);
  assert.equal(snapshot.hospitals[1].bedInventory, null);
});

import test from "node:test";
import assert from "node:assert/strict";
import { approximateTravelMinutes, distanceInKilometers } from "../src/helpers/geo.js";

test("distance uses hospital coordinates and returns a straight-line kilometre value", () => {
  const distance = distanceInKilometers(
    { latitude: 0, longitude: 0 },
    { latitude: 0, longitude: 1 },
  );
  assert.ok(Math.abs(distance - 111.2) < 0.2);
});

test("distance rejects missing or invalid coordinates", () => {
  assert.equal(distanceInKilometers({ latitude: 0, longitude: 0 }, null), null);
  assert.equal(distanceInKilometers({ latitude: 91, longitude: 0 }, { latitude: 0, longitude: 0 }), null);
});

test("travel time is a labeled approximate estimate", () => {
  assert.equal(approximateTravelMinutes(10), 20);
  assert.equal(approximateTravelMinutes(null), null);
  assert.equal(approximateTravelMinutes(-1), null);
});

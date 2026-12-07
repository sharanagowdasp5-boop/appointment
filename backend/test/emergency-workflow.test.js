import test from "node:test";
import assert from "node:assert/strict";
import { canTransitionEmergencyStatus, getEmergencyStatusTransitions } from "../src/services/emergency-workflow.js";

test("emergency requests follow a one-way response lifecycle", () => {
  assert.equal(canTransitionEmergencyStatus("requested", "acknowledged"), true);
  assert.equal(canTransitionEmergencyStatus("acknowledged", "in-progress"), true);
  assert.equal(canTransitionEmergencyStatus("in-progress", "closed"), true);
  assert.equal(canTransitionEmergencyStatus("requested", "in-progress"), false);
  assert.equal(canTransitionEmergencyStatus("closed", "acknowledged"), false);
  assert.deepEqual(getEmergencyStatusTransitions("closed"), []);
});

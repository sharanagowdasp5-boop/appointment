import test from "node:test";
import assert from "node:assert/strict";
import { hospitalClock, isPastSlot } from "../src/helpers/time.js";

test("hospital clock formats dates and times in the configured time zone", () => {
  const instant = new Date("2026-01-02T03:04:00.000Z");
  assert.deepEqual(hospitalClock("UTC", instant), { date: "2026-01-02", time: "03:04" });
  assert.deepEqual(hospitalClock("Asia/Kolkata", instant), { date: "2026-01-02", time: "08:34" });
});

test("past slots are compared in hospital-local time", () => {
  const instant = new Date("2026-01-02T03:04:00.000Z");
  assert.equal(isPastSlot("2026-01-02", "08:30", "Asia/Kolkata", instant), true);
  assert.equal(isPastSlot("2026-01-02", "08:34", "Asia/Kolkata", instant), true);
  assert.equal(isPastSlot("2026-01-02", "08:35", "Asia/Kolkata", instant), false);
  assert.equal(isPastSlot("2026-01-01", "23:59", "Asia/Kolkata", instant), true);
});

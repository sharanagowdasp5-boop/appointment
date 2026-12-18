import test from "node:test";
import assert from "node:assert/strict";
import { csvCell } from "../src/helpers/csv.js";

test("CSV cells quote and escape delimiters and quotes", () => {
  assert.equal(csvCell('North, "Central" Hospital'), '"North, ""Central"" Hospital"');
  assert.equal(csvCell("Line one\nLine two"), '"Line one\nLine two"');
  assert.equal(csvCell(null), '""');
});

test("CSV cells neutralize spreadsheet formulas", () => {
  assert.equal(csvCell("=HYPERLINK(\"https://example.invalid\")"), `"\'=HYPERLINK(""https://example.invalid"")"`);
  assert.equal(csvCell("  +SUM(1,2)"), '"\'  +SUM(1,2)"');
});

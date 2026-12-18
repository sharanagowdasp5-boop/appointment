import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_DB_NAME, resolveDatabaseName } from "../src/config/database.js";

test("resolveDatabaseName defaults to medibook when neither DB_NAME nor URI path is provided", () => {
  assert.equal(DEFAULT_DB_NAME, "medibook");
  assert.equal(resolveDatabaseName("mongodb+srv://user:pass@cluster0.example.mongodb.net/?retryWrites=true", ""), "medibook");
  assert.equal(resolveDatabaseName("mongodb://127.0.0.1:27017", undefined), "medibook");
  assert.equal(resolveDatabaseName("mongodb://127.0.0.1:27017/", "   "), "medibook");
});

test("resolveDatabaseName preserves explicit database names from MONGODB_URI", () => {
  assert.equal(resolveDatabaseName("mongodb+srv://user:pass@cluster0.example.mongodb.net/medibook_prod?retryWrites=true", ""), "medibook_prod");
  assert.equal(resolveDatabaseName("mongodb://host1:27017,host2:27017/hospital_data?replicaSet=rs0", ""), "hospital_data");
  assert.equal(resolveDatabaseName("mongodb://127.0.0.1:27017/appointment/", undefined), "appointment");
});

test("resolveDatabaseName prefers trimmed DB_NAME override and validates MongoDB naming rules", () => {
  assert.equal(resolveDatabaseName("mongodb+srv://user:pass@cluster0.example.mongodb.net/other", "  medibook  "), "medibook");
  assert.throws(() => resolveDatabaseName("mongodb://127.0.0.1:27017", "medi book"));
  assert.throws(() => resolveDatabaseName("mongodb://127.0.0.1:27017", "medi/book"));
  assert.throws(() => resolveDatabaseName("mongodb://127.0.0.1:27017", "a".repeat(64)));
});

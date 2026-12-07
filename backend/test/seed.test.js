import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

test("the development seed refuses to run in production", () => {
  const backendDirectory = fileURLToPath(new URL("..", import.meta.url));
  const result = spawnSync(process.execPath, ["src/scripts/seed.js"], {
    cwd: backendDirectory,
    env: { ...process.env, NODE_ENV: "production" },
    encoding: "utf8",
  });

  assert.equal(result.error, undefined);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Development seed data cannot be added when NODE_ENV is production/);
});

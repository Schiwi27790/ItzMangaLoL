import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { spawnSync } from "node:child_process";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const worker = readFileSync(resolve(root, "src/index.js"), "utf8");
const schema = readFileSync(resolve(root, "schema.sql"), "utf8");
const loadTestPath = resolve(root, "scripts/load-test.mjs");
const loadTest = readFileSync(loadTestPath, "utf8");

test("public response cache evicts least-recently-used entries instead of flushing all keys", () => {
  assert.match(worker, /cache\.delete\(request\.url\);\s*cache\.set\(request\.url, hit\)/);
  assert.match(worker, /cache\.delete\(cache\.keys\(\)\.next\(\)\.value\)/);
  assert.doesNotMatch(worker, /if \(cache\.size >= PUBLIC_CACHE_MAX\) cache\.clear\(\)/);
});

test("D1 has indexes for chat cooldown, board threads, and submission chapter status", () => {
  assert.match(schema, /idx_chat_messages_sub_created ON chat_messages\(sub, created_at DESC\)/);
  assert.match(schema, /idx_chat_messages_parent_created ON chat_messages\(parent_id, created_at DESC\)/);
  assert.match(schema, /idx_sub_chapters_submission_status_created ON sub_chapters\(submission_id, status, created_at ASC\)/);
});

test("existing scheduled refresh remains the bounded background job; no unconfigured queue is introduced", () => {
  assert.match(worker, /async scheduled\(_event, env\)/);
  assert.match(worker, /ENABLE_CRON/);
  assert.match(worker, /claimCronLock/);
});

test("load test script parses and refuses remote targets without explicit opt-in", () => {
  const syntax = spawnSync(process.execPath, ["--check", loadTestPath], { encoding: "utf8" });
  assert.equal(syntax.status, 0, syntax.stderr || syntax.stdout);
  assert.match(loadTest, /if \(!local && !allowRemote\)/);
  assert.match(loadTest, /numberArg\("--concurrency", 5, 1, 20\)/);
  assert.match(loadTest, /numberArg\("--seconds", 5, 1, 30\)/);
});

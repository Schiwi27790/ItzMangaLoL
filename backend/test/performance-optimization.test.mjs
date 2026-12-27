import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const headers = readFileSync(path.join(root, "_headers"), "utf8");
const html = readFileSync(path.join(root, "index.html"), "utf8");

test("static assets use bounded cache lifetimes with stale revalidation", () => {
  assert.match(headers, /\/assets\/\*[\s\S]*?Cache-Control: public, max-age=604800, stale-while-revalidate=86400/);
  assert.match(headers, /\/\*\.js[\s\S]*?Cache-Control: public, max-age=86400, stale-while-revalidate=3600/);
  assert.match(headers, /\/\*\.css[\s\S]*?Cache-Control: public, max-age=86400, stale-while-revalidate=3600/);
  assert.match(headers, /\/site\.webmanifest[\s\S]*?Cache-Control: public, max-age=3600, stale-while-revalidate=3600/);
});

test("series hero cover images are prioritized and decoded asynchronously", () => {
  const prioritizedCovers = html.match(/<img alt="Cover" fetchpriority="high" decoding="async"/g) || [];
  assert.equal(prioritizedCovers.length, 3, "all three series hero cover templates prioritize their main image");
});

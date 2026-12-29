#!/usr/bin/env node
/**
 * Low-impact HTTP smoke/load test for the local ItzMangaLoL API.
 *
 * Safe defaults: localhost only, 5 seconds, 5 concurrent clients, GET only.
 * Remote targets require --allow-remote and are capped at 20 clients / 30 sec.
 */
import { performance } from "node:perf_hooks";

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}
function numberArg(name, fallback, min, max) {
  const n = Number(arg(name, String(fallback)));
  if (!Number.isInteger(n) || n < min || n > max) {
    throw new Error(`${name} must be an integer from ${min} to ${max}`);
  }
  return n;
}
const base = new URL(arg("--url", "http://127.0.0.1:8787"));
const path = arg("--path", "/board");
const seconds = numberArg("--seconds", 5, 1, 30);
const concurrency = numberArg("--concurrency", 5, 1, 20);
const allowRemote = process.argv.includes("--allow-remote");
if (!/^\/(?!\/)/.test(path) || /[\r\n]/.test(path)) throw new Error("--path must be a relative URL path");
if (!["http:", "https:"].includes(base.protocol)) throw new Error("--url must use HTTP or HTTPS");
const local = ["localhost", "127.0.0.1", "::1"].includes(base.hostname);
if (!local && !allowRemote) {
  throw new Error("Remote load tests are disabled by default. Use --allow-remote only with explicit permission and a low traffic window.");
}
if (!local && (seconds > 30 || concurrency > 20)) throw new Error("Remote tests are capped at 30 seconds and 20 clients.");
base.pathname = path;
base.search = "";
base.hash = "";

const deadline = performance.now() + seconds * 1000;
const latencies = [];
let requests = 0, successes = 0, failures = 0, active = 0;
const errors = new Map();
async function worker() {
  while (performance.now() < deadline) {
    active++;
    const started = performance.now();
    try {
      const response = await fetch(base, { method: "GET", signal: AbortSignal.timeout(8000), headers: { accept: "application/json" } });
      await response.arrayBuffer();
      const elapsed = performance.now() - started;
      latencies.push(elapsed);
      requests++;
      if (response.ok) successes++;
      else {
        failures++;
        const key = `HTTP ${response.status}`;
        errors.set(key, (errors.get(key) || 0) + 1);
      }
    } catch (error) {
      requests++;
      failures++;
      const key = error && error.name ? error.name : "network error";
      errors.set(key, (errors.get(key) || 0) + 1);
    } finally {
      active--;
    }
  }
}
await Promise.all(Array.from({ length: concurrency }, () => worker()));
latencies.sort((a, b) => a - b);
const percentile = p => latencies.length ? Math.round(latencies[Math.min(latencies.length - 1, Math.ceil(latencies.length * p) - 1)]) : 0;
console.log(JSON.stringify({
  target: base.origin + base.pathname,
  durationSeconds: seconds,
  concurrency,
  requests,
  successes,
  failures,
  requestsPerSecond: Number((requests / seconds).toFixed(2)),
  latencyMs: { p50: percentile(0.50), p95: percentile(0.95), max: Math.round(latencies.at(-1) || 0) },
  errors: Object.fromEntries(errors),
}, null, 2));
if (requests === 0 || failures > 0) process.exitCode = 1;

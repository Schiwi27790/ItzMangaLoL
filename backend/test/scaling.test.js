import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import worker from "../src/index.js";

function setup() {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(new URL("../schema.sql", import.meta.url), "utf8"));
  const stats = { queries: 0 };
  const DB = {
    prepare(sql) {
      let params = [];
      const exec = (method) => {
        stats.queries++;
        assert.ok(params.length <= 100, "D1 allows at most 100 bound parameters");
        return db.prepare(sql)[method](...params);
      };
      const s = {
        bind(...v) { params = v; return s; },
        async first() { return exec("get") ?? null; },
        async all() { return { results: exec("all") }; },
        async run() { return { meta: exec("run") }; },
      };
      return s;
    },
    async batch(list) { for (const s of list) await s.run(); },
  };
  return { db, stats, env: { DB } };
}
const get = (env, path, headers) => worker.fetch(new Request("https://api.test" + path, { headers }), env);

test("a burst of anonymous /board visitors shares one load", async () => {
  const { env, stats } = setup();
  await get(env, "/board");
  const afterFirst = stats.queries;
  const all = await Promise.all(Array.from({ length: 100 }, () => get(env, "/board")));
  assert.ok(all.every((r) => r.status === 200));
  assert.equal(stats.queries, afterFirst);
  await worker.fetch(new Request("https://api.test/chat", { method: "POST" }), env);
  await get(env, "/board");
  assert.ok(stats.queries > afterFirst, "a write clears the cache");
});

test("GET /updates works with a large library", async () => {
  const { env, db } = setup();
  const t = Date.now();
  db.prepare("INSERT INTO users (sub, created_at, updated_at) VALUES ('u', ?, ?)").run(t, t);
  db.prepare("INSERT INTO sessions (token, sub, expires_at, created_at) VALUES ('tok', 'u', ?, ?)").run(t + 60000, t);
  const fav = Object.fromEntries(Array.from({ length: 50 }, (_, i) => [String(1000 + i), {}]));
  db.prepare("INSERT INTO libraries (sub, data, updated_at) VALUES ('u', ?, ?)").run(JSON.stringify({ fav }), t);
  const res = await get(env, "/updates?ratings=safe", { Authorization: "Bearer tok" });
  assert.equal(res.status, 200);
});

test("another isolate reuses the shared edge cache", async (t) => {
  const store = new Map();
  globalThis.caches = { default: {
    async match(url) { return store.get(url)?.clone(); },
    async put(url, res) { store.set(url, res); },
  } };
  t.after(() => delete globalThis.caches);
  const first = setup(), second = setup();
  await get(first.env, "/board");
  const res = await get(second.env, "/board");
  assert.equal(res.headers.get("cache-control"), "no-store");
  assert.equal((await res.json()).ok, true);
  assert.equal(second.stats.queries, 0);
});

test("anonymous comments and series requests are rate limited", async () => {
  const { env } = setup();
  const post = (path, body) => worker.fetch(new Request("https://api.test" + path, { method: "POST", body: JSON.stringify(body) }), env);
  for (const [path, body] of [["/comments", { alId: "1", body: "hi" }], ["/requests", { name: "x" }]]) {
    for (let i = 0; i < 10; i++) assert.equal((await post(path, body)).status, 201);
    assert.equal((await post(path, body)).status, 429);
  }
});

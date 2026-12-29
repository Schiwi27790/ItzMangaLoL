import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import worker from "../src/index.js";

function makeEnv() {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(new URL("../schema.sql", import.meta.url), "utf8"));
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => db.prepare(sql).run(...args),
  });
  const files = new Map();
  db.prepare("INSERT INTO users (sub,email,name,picture,created_at,updated_at) VALUES ('u1','a@b.c','Me','',1,1)").run();
  db.prepare("INSERT INTO sessions (token,sub,expires_at,created_at) VALUES ('tok','u1',?,1)").run(Date.now() + 1e7);
  return { DB: { prepare: (s) => stmt(s), batch: async (l) => Promise.all(l.map((x) => x.run())) }, files,
    UPLOADS: { put: async (k, v) => files.set(k, v), get: async (k) => (files.has(k) ? { body: files.get(k) } : null), delete: async (k) => files.delete(k) } };
}
// A plain object, because some handlers spread the request into headers, which Node's Request rejects.
const call = (env, path, { method = "GET", headers = {}, body } = {}) =>
  worker.fetch({ url: "https://api.test" + path, method, headers: new Headers(headers), json: async () => JSON.parse(body) }, env, { waitUntil() {} });
const auth = { Authorization: "Bearer tok", "Content-Type": "application/json" };
const put = (env, body) => call(env, "/users/me/profile", { method: "PUT", headers: auth, body: JSON.stringify(body) });

test("custom profile is visible to other readers and picture can be removed", async () => {
  const env = makeEnv();
  const avatar = "data:image/jpeg;base64," + Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2]).toString("base64");
  const saved = await (await put(env, { avatar, bio: "hi", color: "#3b82f6" })).json();
  assert.equal(saved.ok, true);
  assert.equal((await call(env, new URL(saved.avatar).pathname)).headers.get("content-type"), "image/jpeg");
  const { publicId } = await (await call(env, "/users/me/profile-privacy", { headers: auth })).json();
  await call(env, "/users/me/profile-privacy", { method: "PATCH", headers: auth, body: JSON.stringify({ showProfile: true }) });
  const res = await (await call(env, `/users/${publicId}/profile`, )).json(); const { profile } = res;
  assert.deepEqual([profile.avatar, profile.bio, profile.color], [saved.avatar, "hi", "#3b82f6"]);
  assert.equal((await put(env, { avatar: null })).status, 200);
  assert.equal(env.files.size, 0);
});

test("rejects signed-out and non-JPEG uploads", async () => {
  const env = makeEnv();
  assert.equal((await call(env, "/users/me/profile", { method: "PUT", body: "{}" })).status, 401);
  assert.equal((await put(env, { avatar: "data:image/jpeg;base64,PHN2Zz4=" })).status, 400);
});

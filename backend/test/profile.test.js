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
const call = (env, path, { method = "GET", headers = {}, body } = {}) =>
  worker.fetch({ url: "https://api.test" + path, method, headers: new Headers(headers), json: async () => JSON.parse(body) }, env, { waitUntil() {} });
const auth = { Authorization: "Bearer tok", "Content-Type": "application/json" };
const put = (env, body) => call(env, "/users/me/profile", { method: "PUT", headers: auth, body: JSON.stringify(body) });
const JPEG_BASE64 = "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAYEBQYFBAYGBwYHChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCU6/2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCj/wAARCAABAAEDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVWVhZWVpjZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVWVhZWVpjZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDzqiiivjj+kT//2Q==";
const avatar = () => "data:image/jpeg;base64," + JPEG_BASE64;

test("custom profile is visible to other readers and picture can be removed", async () => {
  const env = makeEnv();
  const saved = await (await put(env, { avatar: avatar(), bio: "hi", color: "#3b82f6" })).json();
  assert.equal(saved.ok, true);
  assert.equal((await call(env, new URL(saved.avatar).pathname)).headers.get("content-type"), "image/jpeg");
  const { publicId } = await (await call(env, "/users/me/profile-privacy", { headers: auth })).json();
  await call(env, "/users/me/profile-privacy", { method: "PATCH", headers: auth, body: JSON.stringify({ showProfile: true }) });
  const { profile } = await (await call(env, `/users/${publicId}/profile`)).json();
  assert.deepEqual([profile.avatar, profile.bio, profile.color], [saved.avatar, "hi", "#3b82f6"]);
  assert.equal((await put(env, { avatar: null })).status, 200);
  assert.equal(env.files.size, 0);
});

test("rejects signed-out, malformed, truncated and oversized avatar uploads", async () => {
  const env = makeEnv();
  assert.equal((await call(env, "/users/me/profile", { method: "PUT", body: "{}" })).status, 401);
  assert.equal((await put(env, { avatar: "data:image/jpeg;base64,PHN2Zz4=" })).status, 400);
  assert.equal((await put(env, { avatar: "data:image/jpeg;base64," + JPEG_BASE64.slice(0, -8) })).status, 400);
  assert.equal((await put(env, { avatar: "data:image/jpeg;base64," + Buffer.alloc(100 * 1024 + 1).toString("base64") })).status, 400);
  assert.equal(env.files.size, 0);
});

test("fails closed when profile rate limiting is unavailable", async () => {
  const env = makeEnv();
  const prepare = env.DB.prepare;
  env.DB.prepare = (sql) => {
    if (/INSERT INTO sub_rate_limits/i.test(sql)) throw new Error("D1 unavailable");
    return prepare(sql);
  };
  const res = await put(env, { avatar: avatar(), bio: "should not save" });
  assert.equal(res.status, 500);
  assert.equal(env.files.size, 0);
});

test("removes a newly uploaded avatar when the profile database write fails", async () => {
  const env = makeEnv();
  const prepare = env.DB.prepare;
  env.DB.prepare = (sql) => {
    if (/INSERT INTO user_profiles/i.test(sql)) return { bind: () => ({ run: async () => { throw new Error("D1 write failed"); } }) };
    return prepare(sql);
  };
  const res = await put(env, { avatar: avatar(), bio: "not persisted" });
  assert.equal(res.status, 500);
  assert.equal(env.files.size, 0);
});

test("concurrent profile writes cannot exceed the atomic hourly limit", async () => {
  const env = makeEnv();
  const responses = await Promise.all(Array.from({ length: 24 }, (_, i) => put(env, { bio: "update " + i })));
  assert.equal(responses.filter((r) => r.status === 200).length, 20);
  assert.equal(responses.filter((r) => r.status === 429).length, 4);
});

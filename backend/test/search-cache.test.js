import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

test("identical searches reach the source once; failures are not cached", async () => {
  const realFetch = globalThis.fetch, realCaches = globalThis.caches;
  const store = new Map();
  globalThis.caches = { default: { match: async (k) => store.get(k)?.clone(), put: async (k, v) => void store.set(k, v) } };
  let calls = 0, status = 500;
  globalThis.fetch = async () => { calls++; return new Response('{"data":[]}', { status, headers: { "content-type": "application/json" } }); };
  const get = () => worker.fetch(new Request("https://api.itzmangalol.online/manga?title=solo", { headers: { Origin: "https://itzmangalol.online" } }), {});
  try {
    await get();
    assert.equal(store.size, 0, "errors are not cached");
    status = 200; calls = 0;
    const burst = await Promise.all(Array.from({ length: 20 }, get));
    await get();
    assert.equal(calls, 1);
    assert.equal(burst[19].status, 200);
    assert.equal(burst[19].headers.get("access-control-allow-origin"), "https://itzmangalol.online");
  } finally {
    globalThis.fetch = realFetch; globalThis.caches = realCaches;
  }
});

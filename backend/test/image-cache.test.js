import test from "node:test";
import assert from "node:assert/strict";
import { handleProxy } from "../../proxy/worker.js";

test("image proxy edge-caches original bytes without changing image quality", async () => {
  const oldFetch = globalThis.fetch;
  const oldCaches = Object.getOwnPropertyDescriptor(globalThis, "caches");
  const entries = new Map();
  const pending = [];
  let upstreamCalls = 0;
  const bytes = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 4]);

  Object.defineProperty(globalThis, "caches", {
    configurable: true,
    value: {
      default: {
        async match(request) {
          const hit = entries.get(request.url);
          return hit ? hit.clone() : undefined;
        },
        async put(request, response) {
          entries.set(request.url, response.clone());
        },
      },
    },
  });
  globalThis.fetch = async () => {
    upstreamCalls++;
    return new Response(bytes.slice(), {
      status: 200,
      headers: { "Content-Type": "image/png" },
    });
  };

  try {
    const makeRequest = () => new Request(
      "https://api.itzmangalol.online/img?u=" +
        encodeURIComponent("https://cdn.asurascans.com/chapters/page-1.png"),
      { headers: { Origin: "https://itzmangalol.online" } },
    );
    const ctx = { waitUntil(promise) { pending.push(promise); } };

    const first = await handleProxy(makeRequest(), ctx);
    await Promise.all(pending);
    const firstBytes = new Uint8Array(await first.arrayBuffer());
    const second = await handleProxy(makeRequest());
    const secondBytes = new Uint8Array(await second.arrayBuffer());

    assert.equal(upstreamCalls, 1, "the second reader request is served from the edge cache");
    assert.equal(first.headers.get("content-type"), "image/png");
    assert.equal(second.headers.get("content-type"), "image/png");
    assert.equal(second.headers.get("access-control-allow-origin"), "https://itzmangalol.online");
    assert.match(second.headers.get("cache-control") || "", /s-maxage=604800/);
    assert.deepEqual([...firstBytes], [...bytes], "the first response preserves every original byte");
    assert.deepEqual([...secondBytes], [...bytes], "the cached response preserves every original byte");
  } finally {
    globalThis.fetch = oldFetch;
    if (oldCaches) Object.defineProperty(globalThis, "caches", oldCaches);
    else delete globalThis.caches;
  }
});

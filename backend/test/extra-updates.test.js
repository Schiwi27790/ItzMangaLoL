import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

test("library updates include Asura and Flame chapters", async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const u = String(input.url || input);
    if (u.includes("/_next/data/")) return Response.json({ pageProps: { chapters: [{ token: "abc", chapter: "7", release_date: 1700000000 }] } });
    if (u.includes("flamecomics")) return new Response('<script id="__NEXT_DATA__" type="application/json">{"buildId":"b1"}</script>', { headers: { "content-type": "text/html" } });
    if (u === "https://api.asurascans.com/api/series/some-series") return Response.json({ series: { public_url: "/comics/some-series-c987e2a8" } });
    if (u === "https://asurascans.com/comics/some-series-c987e2a8") return new Response('<astro-island props="{&quot;chapters&quot;:[1,[[0,{&quot;number&quot;:[0,3],&quot;published_at&quot;:[0,&quot;2026-01-01&quot;]}],[0,{&quot;number&quot;:[0,4],&quot;is_locked&quot;:[0,true]}]]]}"></astro-island>', { headers: { "content-type": "text/html" } });
    return Response.json({ data: [] });
  };
  const env = { DB: { prepare: () => ({ bind() { return this; }, first: async () => null, run: async () => ({ meta: { changes: 1 } }), all: async () => ({ results: [] }) }), batch: async () => [], exec: async () => {} } };
  try {
    const res = await worker.fetch(new Request("https://api.itzmangalol.online/updates", {
      method: "POST", headers: { Origin: "https://itzmangalol.online" },
      body: JSON.stringify({ items: [{ al: 1, src: "both", asura: "some-series", flame: "5" }] })
    }), env);
    const body = await res.json();
    assert.deepEqual(body.updates["1"].map(c => c.cid).sort(), ["as-3", "fl-abc"], JSON.stringify(body));
  } finally { globalThis.fetch = realFetch; }
});

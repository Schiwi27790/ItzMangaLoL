import test from "node:test";
import assert from "node:assert/strict";
import { handleProxy } from "../../proxy/worker.js";

test("Asura chapter and page extraction uses the public Astro page props", async () => {
  const oldFetch = globalThis.fetch;
  const requests = [];
  const chapterHtml = '<div props="{&quot;chapters&quot;:[{&quot;number&quot;:151,&quot;title&quot;:&quot;Chapter 151&quot;,&quot;created_at&quot;:&quot;2026-12-28T00:00:00Z&quot;},{&quot;number&quot;:152,&quot;is_premium&quot;:true}]}"></div>';
  const pageHtml = '<div props="{&quot;pages&quot;:[{&quot;url&quot;:&quot;https://cdn.asurascans.com/pages/151-1.jpg&quot;,&quot;tiles&quot;:[1,0,3,2],&quot;tile_cols&quot;:2,&quot;tile_rows&quot;:2}]}"></div>';
  globalThis.fetch = async url => {
    const target = String(url);
    requests.push(target);
    if (target.includes("api.asurascans.com/api/series/")) {
      return Response.json({ series: { public_url: "/comics/test-series-c987e2a8" } });
    }
    const html = target.includes("/chapter/") ? pageHtml : chapterHtml;
    return new Response(html, { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } });
  };
  try {
    const list = await handleProxy(new Request("https://api.itzmangalol.online/asura/series/test-series/chapters", {
      headers: { Origin: "https://itzmangalol.online" },
    }));
    const listJson = await list.json();
    assert.equal(listJson.ok, true);
    assert.equal(listJson.data[0].number, "151");
    assert.equal(listJson.data[0].is_premium, false);
    assert.equal(listJson.data[1].is_premium, true);
    const chapter = await handleProxy(new Request("https://api.itzmangalol.online/asura/series/test-series/chapters/151", {
      headers: { Origin: "https://itzmangalol.online" },
    }));
    const chapterJson = await chapter.json();
    assert.equal(chapterJson.ok, true);
    assert.equal(chapterJson.pages[0].url, "https://cdn.asurascans.com/pages/151-1.jpg");
    assert.deepEqual(chapterJson.pages[0].tiles, [1, 0, 3, 2]);
    assert.ok(requests.some(url => url.endsWith("/comics/test-series-c987e2a8")));
    assert.ok(requests.some(url => url.endsWith("/comics/test-series-c987e2a8/chapter/151")));
  } finally {
    globalThis.fetch = oldFetch;
  }
});

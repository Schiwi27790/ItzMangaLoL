import test from "node:test";
import assert from "node:assert/strict";
import { handleProxy } from "../../proxy/worker.js";

test("Asura chapter and page extraction uses the public Astro page props", async () => {
  const oldFetch = globalThis.fetch;
  const requests = [];
  const chapterHtml = '<astro-island props="{&quot;chapters&quot;:[1,[[0,{&quot;number&quot;:[0,151],&quot;title&quot;:[0,&quot;Chapter 151&quot;],&quot;created_at&quot;:[0,&quot;2026-12-28T00:00:00Z&quot;],&quot;is_premium&quot;:[0,false]}],[0,{&quot;number&quot;:[0,152],&quot;is_premium&quot;:[0,true]}]]]}"></astro-island>';
  const pageHtml = '<astro-island props="{&quot;pages&quot;:[1,[[0,{&quot;url&quot;:[0,&quot;https://cdn.asurascans.com/pages/151-1.jpg&quot;],&quot;tiles&quot;:[1,[[0,1],[0,0],[0,3],[0,2]]],&quot;tile_cols&quot;:[0,2],&quot;tile_rows&quot;:[0,2]}]]]}"></astro-island>';
  globalThis.fetch = async url => {
    const target = String(url);
    requests.push(target);
    if (target.includes("api.asurascans.com/api/series/")) {
      return Response.json({ series: { public_url: "/comics/test-series-c987e2a8" } });
    }
    if (target.startsWith("https://asurascans.com/")) {
      return new Response(null, { status: 302, headers: { Location: target.replace("https://asurascans.com/", "https://www.asurascans.com/") } });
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
    assert.ok(requests.some(url => url.endsWith("/comics/test-series-c987e2a8")));\n    assert.ok(requests.some(url => url.startsWith("https://www.asurascans.com/")), "trusted Asura redirects are followed");
    assert.ok(requests.some(url => url.endsWith("/comics/test-series-c987e2a8/chapter/151")));
  } finally {
    globalThis.fetch = oldFetch;
  }
});

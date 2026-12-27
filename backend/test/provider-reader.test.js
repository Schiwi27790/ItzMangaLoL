import test from "node:test";
import assert from "node:assert/strict";
import { handleProxy } from "../../proxy/worker.js";

const originalFetch = globalThis.fetch;
test.afterEach(() => { globalThis.fetch = originalFetch; });

const cases = [
  {
    name: "Asura chapter pages",
    route: "/asura/chapter?slug=demo-series&chapter=2",
    upstream: "https://asurascans.com/comics/demo-series/chapter/2",
    image: "https://cdn.asurascans.com/asura-images/chapters/demo-series/2/page-01.webp?v=1",
  },
  {
    name: "EZManga chapter pages",
    route: "/ezmanga/chapter?slug=demo-series&chapter=chapter-1",
    upstream: "https://ezmanga.org/series/demo-series/chapter-1",
    image: "https://media.ezmanga.org/file/x/upload/series/demo-series/abc/00.webp",
  },
  {
    name: "MangaFreak chapter pages",
    route: "/mangafreak/chapter?id=Read1_Demo_Chapter_1",
    upstream: "https://ww3.mangafreak.me/Read1_Demo_Chapter_1",
    image: "https://images.mangafreak.me/mangas/demo/demo_1/demo_1_1.jpg",
  },
  {
    name: "Flame Comics chapter pages",
    route: "/flame/chapter?id=1&token=chapter-token",
    upstream: "https://flamecomics.xyz/series/1/chapter-token",
    image: "https://cdn.flamecomics.xyz/uploads/images/series/1/chapter-token/page-01.jpg",
  },
];

for (const item of cases) {
  test(item.name + " are extracted from the provider HTML", async () => {
    globalThis.fetch = async (url) => {
      assert.equal(String(url), item.upstream);
      return new Response('<html><body><img src="' + item.image + '"></body></html>', {
        status: 200,
        headers: { "Content-Type": "text/html; charset=utf-8" },
      });
    };
    const response = await handleProxy(new Request("https://proxy.internal" + item.route));
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.equal(data.ok, true);
    assert.deepEqual(data.pages, [item.image]);
  });
}

test("provider image proxy rejects unapproved hosts", async () => {
  globalThis.fetch = async () => { throw new Error("must not fetch an unapproved host"); };
  const response = await handleProxy(new Request("https://proxy.internal/img?u=" + encodeURIComponent("https://evil.example/image.jpg")));
  assert.equal(response.status, 400);
});

for (const host of ["cdn.asurascans.com", "media.ezmanga.org", "images.mangafreak.me", "cdn.flamecomics.xyz"]) {
  test("image proxy accepts approved provider host " + host, async () => {
    const imageUrl = "https://" + host + "/reader/page-1.webp";
    globalThis.fetch = async (url) => {
      assert.equal(String(url), imageUrl);
      return new Response("image-bytes", { status: 200, headers: { "Content-Type": "image/webp" } });
    };
    const response = await handleProxy(new Request("https://proxy.internal/img?u=" + encodeURIComponent(imageUrl)));
    assert.equal(response.status, 200);
    assert.equal(await response.text(), "image-bytes");
  });
}

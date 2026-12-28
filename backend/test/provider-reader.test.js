import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

const env = { ALLOWED_ORIGINS: "https://itzmangalol.online" };
const origin = "https://itzmangalol.online";
const req = path => new Request("https://api.test" + path, { headers: { Origin: origin } });
const json = value => new Response(JSON.stringify(value), { status: 200, headers: { "content-type": "application/json; charset=utf-8" } });

test("MangaFreak chapter route extracts only trusted manga page images", async () => {
  const original = globalThis.fetch;
  let requested = "";
  globalThis.fetch = async url => {
    requested = String(url);
    return new Response('<img src="https://images.mangafreak.me/mangas/one/one_1.jpg"><img src="https://evil.example/steal.jpg"><img src="https://images.mangafreak.me/share/logo.jpg">', { status: 200, headers: { "content-type": "text/html" } });
  };
  try {
    const response = await worker.fetch(req("/mangafreak/chapter?id=Read1_One_Piece_1203"), env);
    const data = await response.json();
    assert.equal(response.status, 200);
    assert.equal(requested, "https://ww3.mangafreak.me/Read1_One_Piece_1203");
    assert.deepEqual(data.pages, ["https://images.mangafreak.me/mangas/one/one_1.jpg"]);
    const invalid = await worker.fetch(req("/mangafreak/chapter?id=https://evil.example"), env);
    assert.equal(invalid.status, 400);
  } finally { globalThis.fetch = original; }
});

test("EZManga chapter route rejects paid chapters and returns validated public pages", async () => {
  const original = globalThis.fetch;
  let body = { number: 1, images: [{ url: "https://media.ezmanga.org/file/chapter/01.webp" }, { url: "https://evil.example/x.jpg" }] };
  globalThis.fetch = async () => json(body);
  try {
    const response = await worker.fetch(req("/ezmanga/series/i-only-want-your-child/chapters/chapter-1"), env);
    const data = await response.json();
    assert.equal(response.status, 200);
    assert.deepEqual(data.pages, ["https://media.ezmanga.org/file/chapter/01.webp"]);
    body = { requiresPurchase: true, images: [{ url: "https://media.ezmanga.org/file/paid.webp" }] };
    const paid = await worker.fetch(req("/ezmanga/series/i-only-want-your-child/chapters/chapter-2"), env);
    assert.equal(paid.status, 403);
  } finally { globalThis.fetch = original; }
});

test("Flame Comics chapter route resolves Next.js page images from the chapter token", async () => {
  const original = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async url => {
    calls.push(String(url));
    if (calls.length === 1) return new Response('<script id="__NEXT_DATA__">{"buildId":"build-test"}</script>', { status: 200, headers: { "content-type": "text/html" } });
    return json({ pageProps: { chapter: { chapter: "12", release_date: 1739810437, images: { 0: { name: "SL-12-00.jpg" }, 1: { name: "../bad.jpg" } } } } });
  };
  try {
    const response = await worker.fetch(req("/flame/chapter/1/abc123"), env);
    const data = await response.json();
    assert.equal(response.status, 200);
    assert.equal(data.number, "12");
    assert.deepEqual(data.pages, ["https://cdn.flamecomics.xyz/uploads/images/series/1/abc123/SL-12-00.jpg?1739810437"]);
    assert.match(calls[1], /_next\/data\/build-test\/series\/1\/abc123\.json/);
  } finally { globalThis.fetch = original; }
});

test("Asura chapter route extracts public pages from the chapter Astro props", async () => {
  const original = globalThis.fetch;
  const requested = [];
  globalThis.fetch = async url => {
    const target = String(url);
    requested.push(target);
    if (target.includes("api.asurascans.com/api/series/")) return Response.json({ series: { public_url: "/comics/series-slug-c987e2a8" } });
    if (target.startsWith("https://asurascans.com/")) return new Response(null, { status: 302, headers: { Location: target.replace("https://asurascans.com/", "https://www.asurascans.com/") } });
    return new Response('<astro-island props="{&quot;pages&quot;:[1,[[0,{&quot;url&quot;:[0,&quot;https://cdn.asurascans.com/asura-images/chapter/01.webp&quot;]}]]]}"></astro-island>', { status: 200, headers: { "content-type": "text/html; charset=utf-8" } });
  };
  try {
    const response = await worker.fetch(req("/asura/series/series-slug/chapters/7"), env);
    const data = await response.json();
    assert.equal(response.status, 200);
    assert.equal(data.ok, true);
    assert.ok(requested.includes("https://www.asurascans.com/comics/series-slug-c987e2a8/chapter/7"));
    assert.equal(data.pages[0].url, "https://cdn.asurascans.com/asura-images/chapter/01.webp");
  } finally { globalThis.fetch = original; }
});

test("image proxy accepts only the four provider CDN hosts", async () => {
  const original = globalThis.fetch;
  let seen;
  globalThis.fetch = async (url, init = {}) => {
    seen = { url: String(url), referer: init.headers && init.headers.Referer };
    return new Response("IMAGE", { status: 200, headers: { "content-type": "image/jpeg" } });
  };
  try {
    const cases = [
      ["https://cdn.asurascans.com/a.webp", "https://asurascans.com/"],
      ["https://images.mangafreak.me/mangas/a.jpg", "https://ww3.mangafreak.me/"],
      ["https://cdn.flamecomics.xyz/uploads/a.jpg", "https://flamecomics.xyz/"],
      ["https://media.ezmanga.org/file/a.webp", "https://ezmanga.org/"],
    ];
    for (const [url, referer] of cases) {
      const response = await worker.fetch(req("/img?u=" + encodeURIComponent(url)), env);
      assert.equal(response.status, 200, url);
      assert.equal(seen.url, url);
      assert.equal(seen.referer, referer);
    }
  } finally { globalThis.fetch = original; }
});

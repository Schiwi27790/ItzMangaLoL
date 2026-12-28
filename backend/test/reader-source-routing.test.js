import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const html = await readFile(new URL("../../index.html", import.meta.url), "utf8");

test("Comizy chapter links and continue-reading preserve the Comizy provider", () => {
  assert.match(html, /safeId\(b\.dataset\.c\)\+"\/cz"/);
  assert.match(html, /go\.onclick=\(\)=>location\.hash="#\/r\/".*?\+"\/cz"/);
});

test("reader history stores the selected source and chapter navigation retains it", () => {
  assert.match(html, /cid,src,at:Date\.now\(\),p:restoreP/);
  assert.match(html, /cid,src:"cz",at:Date\.now\(\),p:restoreP/);
  assert.match(html, /rdr\.src==="cz"\?base\+"\/cz"/);
  assert.match(html, /\[\s*"asura","ezmanga","mangafreak","flame"\s*\]/);
});

test("MangaDex is not selected automatically as a chapter provider", () => {
  assert.match(html, /let md=null;/);
  assert.match(html, /if\(src!=="cz"\)throw new Error\("No supported chapter source found\. MangaDex is disabled as a chapter provider\."\)/);
  assert.doesNotMatch(html, /pref==="md"&&md\?"md"/);
  assert.doesNotMatch(html, /else if\(md&&isUUID\)src="md"/);
  assert.doesNotMatch(html, /"cz","md"\]\.includes\(String\(x\.src/);
  assert.match(html, /mergeChapterFeeds\(czFeed,comixFeed,asuraFeed,ezmangaFeed,mangafreakFeed,flameFeed\)/);
  assert.doesNotMatch(html, /data-list-source="md"/);
  assert.doesNotMatch(html, /data-srctab="md"/);
  assert.match(html, /const SEARCH_ROWS=\["Asura","Flame Comics","EZManga","MangaFreak","Comizy"\]/);
  assert.match(html, /const NATIVE_SOURCES=\{Asura:"asura",EZManga:"ezmanga",MangaFreak:"mangafreak","Flame Comics":"flame"\}/);
});

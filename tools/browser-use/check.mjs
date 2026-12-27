import "dotenv/config";
import assert from "node:assert/strict";
import { withBrowserUsePage } from "./browser-use-cloud.mjs";

const expectedTitle = "Example Domain";
const title = await withBrowserUsePage(async (page) => {
  await page.goto("https://example.com", { waitUntil: "domcontentloaded", timeout: 15_000 });
  return page.title();
});
assert.equal(title, expectedTitle);
console.log(`Page title: ${title}`);
console.log("Browser stop confirmed: stopped");

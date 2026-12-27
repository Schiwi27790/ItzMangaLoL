import "dotenv/config";
import assert from "node:assert/strict";
import { withBrowserUsePage } from "./browser-use-cloud.mjs";

try {
  const title = await withBrowserUsePage(async (page) => {
    await page.goto("https://example.com", {
      waitUntil: "domcontentloaded",
      timeout: 15_000,
    });
    return page.title();
  });

  assert.equal(title, "Example Domain");
  console.log(`Page title: ${title}`);
  console.log("Browser stop confirmed: stopped");
} catch (error) {
  console.error(`Browser Use check failed: ${error.message}`);

  if (error.cleanupError) {
    console.error(error.cleanupError.message);
  }

  if (Array.isArray(error.activeBrowsers)) {
    console.error("Active browsers (not stopped by this check):");
    for (const browser of error.activeBrowsers) {
      console.error(`- ID: ${browser.id}; startedAt: ${browser.startedAt ?? "unknown"}; status: ${browser.status}`);
    }
  }

  if (error.activeBrowserListError) {
    console.error(`Could not list active browsers: ${error.activeBrowserListError}`);
  }

  process.exitCode = 1;
}

import "dotenv/config";
import { BrowserUse } from "browser-use-sdk/v4";
import { chromium } from "playwright-core";

const API_TIMEOUT_MS = 15_000;
const CDP_TIMEOUT_MS = 15_000;
const PAGE_TIMEOUT_MS = 15_000;
const CLOSE_TIMEOUT_MS = 15_000;

function withTimeout(promise, ms, label) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

function safeError(error) {
  const message = error instanceof Error ? error.message : String(error);
  return message.replace(/wss?:\/\/[^\s"'\x60]+/gi, "[redacted CDP URL]");
}

/**
 * Creates a five-minute Browser Use Cloud browser, connects over CDP,
 * invokes callback(page), disconnects, and stops the paid browser session.
 */
export async function withBrowserUsePage(callback) {
  if (typeof callback !== "function") throw new TypeError("callback must be a function");
  if (!process.env.BROWSER_USE_API_KEY) {
    throw new Error("BROWSER_USE_API_KEY is not set. Add it to tools/browser-use/.env.");
  }

  const client = new BrowserUse({ apiKey: process.env.BROWSER_USE_API_KEY, timeout: API_TIMEOUT_MS });
  let session;
  let browser;
  let primaryError;

  try {
    session = await withTimeout(client.browsers.create({ timeout: 5 }), API_TIMEOUT_MS, "Browser creation");
    if (!session?.id || !session?.cdpUrl) throw new Error("Browser creation returned an incomplete session");

    try {
      browser = await withTimeout(chromium.connectOverCDP(session.cdpUrl), CDP_TIMEOUT_MS, "CDP connection")
        .catch(() => { throw new Error("CDP connection failed (private connection details redacted)"); });
      const page = await withTimeout(browser.newPage(), PAGE_TIMEOUT_MS, "Opening page");
      return await callback(page);
    } finally {
      if (browser) {
        await withTimeout(browser.close(), CLOSE_TIMEOUT_MS, "Closing CDP connection");
      }
    }
  } catch (error) {
    primaryError = new Error(safeError(error), { cause: error });
    throw primaryError;
  } finally {
    if (session?.id) {
      try {
        const stopped = await withTimeout(client.browsers.stop(session.id), API_TIMEOUT_MS, "Stopping browser");
        if (stopped?.status !== "stopped") {
          throw new Error(`Browser stop was not confirmed (status: ${stopped?.status ?? "unknown"})`);
        }
      } catch (stopError) {
        const status = stopError?.status ?? stopError?.response?.status;
        if (status !== 403 && !String(stopError?.message ?? "").includes("403")) {
          try {
            const retry = await withTimeout(client.browsers.stop(session.id), API_TIMEOUT_MS, "Retrying browser stop");
            if (retry?.status !== "stopped") throw new Error("Browser stop retry did not confirm stopped status");
          } catch (retryError) {
            const message = safeError(retryError);
            const cleanupError = new Error(`Cleanup not confirmed for session ${session.id}: ${message}`);
            if (primaryError) primaryError.cleanupError = cleanupError;
            else throw cleanupError;
          }
        } else {
          const cleanupError = new Error(`Cleanup not confirmed for session ${session.id}: stop returned 403`);
          if (primaryError) primaryError.cleanupError = cleanupError;
          else throw cleanupError;
        }
      }
    }
  }
}

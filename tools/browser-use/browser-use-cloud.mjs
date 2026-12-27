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

function httpStatus(error) {
  const candidates = [
    error?.status,
    error?.statusCode,
    error?.response?.status,
    error?.cause?.status,
    error?.cause?.response?.status,
  ];
  for (const candidate of candidates) {
    const status = Number(candidate);
    if (Number.isInteger(status) && status >= 100 && status <= 599) return status;
  }
  const match = safeError(error).match(/\b(401|402|403|429)\b/);
  return match ? Number(match[1]) : undefined;
}

function errorDetail(error) {
  const detail = error?.detail ?? error?.response?.data?.detail ?? error?.body?.detail;
  if (typeof detail === "string") return detail;
  if (detail !== undefined) {
    try { return JSON.stringify(detail); } catch { /* use the safe message */ }
  }
  return safeError(error);
}

async function listActiveBrowsers(client) {
  const browsers = [];
  let pageNumber = 1;
  let totalItems = Infinity;

  while (browsers.length < totalItems) {
    const page = await withTimeout(
      client.browsers.list({ filterBy: "active", pageSize: 100, pageNumber }),
      API_TIMEOUT_MS,
      "Listing active browsers",
    );
    const items = Array.isArray(page?.items) ? page.items : [];
    browsers.push(...items.map((item) => ({
      id: item.id,
      startedAt: item.startedAt ?? null,
      status: item.status ?? "unknown",
    })));
    totalItems = Number.isFinite(page?.totalItems) ? page.totalItems : browsers.length;
    if (items.length === 0) break;
    pageNumber += 1;
  }

  return browsers;
}

/**
 * Creates a five-minute Browser Use Cloud browser, connects over CDP,
 * invokes callback(page), closes the CDP connection, and stops the
 * hosted browser through the API even when connection/page/close fails.
 */
export async function withBrowserUsePage(callback) {
  if (typeof callback !== "function") throw new TypeError("callback must be a function");
  if (!process.env.BROWSER_USE_API_KEY) {
    throw new Error("BROWSER_USE_API_KEY is not set. Add it to tools/browser-use/.env.");
  }

  // BrowserUse reads BROWSER_USE_API_KEY from the environment.
  const client = new BrowserUse();
  let session;
  let browser;
  let primaryError;

  try {
    try {
      session = await withTimeout(
        client.browsers.create({ timeout: 5 }),
        API_TIMEOUT_MS,
        "Browser creation",
      );
    } catch (createError) {
      // A timed-out create may have succeeded remotely. Never create a second
      // browser to resolve an ambiguous result; list active sessions instead.
      const status = httpStatus(createError);
      let activeBrowsers;
      let listError;
      try {
        activeBrowsers = await listActiveBrowsers(client);
      } catch (error) {
        listError = safeError(error);
      }
      const detail = errorDetail(createError);
      const failure = new Error(
        `Browser creation failed${status ? ` (HTTP ${status})` : ""}: ${detail}`,
        { cause: createError },
      );
      if (activeBrowsers) failure.activeBrowsers = activeBrowsers;
      if (listError) failure.activeBrowserListError = listError;
      throw failure;
    }

    if (!session?.id || !session?.cdpUrl) {
      throw new Error(`Browser creation returned an incomplete session (session ID: ${session?.id ?? "unknown"}; CDP URL missing)`);
    }

    try {
      browser = await withTimeout(
        chromium.connectOverCDP(session.cdpUrl),
        CDP_TIMEOUT_MS,
        "CDP connection",
      ).catch((error) => {
        throw new Error(`CDP connection failed: ${safeError(error)}`);
      });

      const page = await withTimeout(browser.newPage(), PAGE_TIMEOUT_MS, "Opening page");
      return await callback(page);
    } finally {
      if (browser) {
        await withTimeout(browser.close(), CLOSE_TIMEOUT_MS, "Closing CDP connection");
      }
    }
  } catch (error) {
    primaryError = new Error(safeError(error), { cause: error });
    for (const field of ["activeBrowsers", "activeBrowserListError"]) {
      if (error?.[field] !== undefined) primaryError[field] = error[field];
    }
    throw primaryError;
  } finally {
    if (session?.id) {
      try {
        const stopped = await withTimeout(
          client.browsers.stop(session.id),
          API_TIMEOUT_MS,
          "Stopping browser",
        );
        if (stopped?.status !== "stopped") {
          throw new Error(`Browser stop was not confirmed (status: ${stopped?.status ?? "unknown"})`);
        }
      } catch (stopError) {
        const status = httpStatus(stopError);
        if (status !== 403) {
          try {
            const retry = await withTimeout(
              client.browsers.stop(session.id),
              API_TIMEOUT_MS,
              "Retrying browser stop",
            );
            if (retry?.status !== "stopped") {
              throw new Error(`Browser stop retry was not confirmed (status: ${retry?.status ?? "unknown"})`);
            }
          } catch (retryError) {
            const cleanupError = new Error(
              `Cleanup not confirmed for session ${session.id}: ${errorDetail(retryError)}`,
            );
            if (primaryError) primaryError.cleanupError = cleanupError;
            else throw cleanupError;
          }
        } else {
          const cleanupError = new Error(
            `Cleanup not confirmed for session ${session.id}: HTTP 403: ${errorDetail(stopError)}`,
          );
          if (primaryError) primaryError.cleanupError = cleanupError;
          else throw cleanupError;
        }
      }
    }
  }
}

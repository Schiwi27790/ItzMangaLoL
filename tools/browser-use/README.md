# Browser Use Cloud integration check

This isolated Node.js ESM utility uses the repository's npm/Node toolchain without changing the Cloudflare Worker runtime or its dependencies. It uses the documented Browser Use SDK v4 + Playwright Core CDP integration.

## Configure

Create `.env` in this directory and set:

```dotenv
BROWSER_USE_API_KEY=your_full_access_api_key
```

The `.env` file is git-ignored. Never commit or print the API key or CDP URL. The SDK reads `BROWSER_USE_API_KEY` from the environment after dotenv loads it.

## Install and run

```sh
cd tools/browser-use
npm install
npm run check
```

The check creates one five-minute hosted browser, opens https://example.com, asserts the title is `Example Domain`, closes the CDP connection, and stops the hosted session in a `finally` block. Browser creation, CDP connection, page creation/navigation, CDP close, and each API request have 15-second limits.

If browser creation times out or fails ambiguously, the script does not create another browser. It lists active browser IDs and start times instead. Stop is retried once only when the stop request fails or does not confirm `stopped`; it is never retried after HTTP 403. An unconfirmed cleanup prints the session ID.

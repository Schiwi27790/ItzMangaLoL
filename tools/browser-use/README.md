# Browser Use Cloud integration check

This isolated Node.js ESM utility uses the repository's npm/Node toolchain without changing the Cloudflare Worker runtime or its dependencies.

## Configure

Create `.env` in this directory and set:

```dotenv
BROWSER_USE_API_KEY=your_full_access_api_key
```

The `.env` file is git-ignored. Never commit or print the API key or CDP URL.

## Install and run

```sh
cd tools/browser-use
npm install
npm run check
```

The check creates one five-minute hosted browser, opens https://example.com, asserts the title is `Example Domain`, disconnects, and stops the hosted session in a `finally` block. API requests, CDP connection, page creation/navigation, and CDP close have 15-second limits. Stop is retried once unless the API returns 403.

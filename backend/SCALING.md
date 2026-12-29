# Backend scaling notes

## Current deployment model

ItzMangaLoL runs on Cloudflare Workers with D1 and R2. Workers are stateless and Cloudflare automatically distributes requests across its edge network; there is no single application server to manually replicate.

## Caching (Redis alternative)

Redis is not added. A separate Redis service would add an external dependency, credentials, network latency, and operational cost without solving a demonstrated bottleneck in this Worker deployment. The backend already uses Cloudflare Cache API plus a per-isolate in-flight/public response cache and a five-minute search cache.

The in-memory public response cache now uses least-recently-used eviction. When its 50-key cap is reached, it evicts one oldest key instead of clearing all entries, avoiding a burst of simultaneous D1 reloads. The cache remains short-lived (10 seconds) and only anonymous/public routes use it; authenticated board reads bypass it.

## Database indexes

Added D1 indexes for:
- Chat cooldown lookup by user and newest message time.
- Board thread lookup by parent and newest message time.
- Submission chapter lookup by submission and status.

Indexes are created with `IF NOT EXISTS` in `schema.sql`, which the existing backend deploy workflow applies before deploying the Worker.

## Background jobs

The project already has a scheduled 15-minute refresh with a D1 overlap lock, stale-only refresh, and strict request caps. This is retained. A Cloudflare Queue is not added because no queue binding or producer/consumer workflow currently exists, and the existing cron is intentionally constrained to avoid exceeding Workers subrequest/CPU limits. A queue should be introduced only for a measured job backlog and after confirming account plan/binding availability.

## Load testing

Run against a local Wrangler Worker by default:

```sh
cd backend
npm run loadtest -- --url http://127.0.0.1:8787 --path /board --seconds 10 --concurrency 5
```

Defaults are localhost, 5 seconds, and 5 concurrent GET clients. The script caps concurrency at 20 and duration at 30 seconds. Remote targets are refused unless `--allow-remote` is explicitly supplied. Do not run stress tests against production without an agreed low-traffic window.

## Rollout

The deploy workflow runs the backend regression suite and applies the D1 schema before deploying the Worker. Confirm the workflow and production health endpoint after each scaling change.

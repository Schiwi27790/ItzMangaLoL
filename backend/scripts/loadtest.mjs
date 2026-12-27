// Load test: node backend/scripts/loadtest.mjs [url] [total] [concurrency]
// Defaults to a local `wrangler dev`. Against production, every request counts
// toward the Workers free plan's 100,000/day, so keep totals small.
const [url = "http://localhost:8787/board", total = "200", concurrency = "20"] = process.argv.slice(2);
const times = [];
const statuses = {};
let left = Number(total);
const started = performance.now();

await Promise.all(Array.from({ length: Number(concurrency) }, async () => {
  while (left-- > 0) {
    const t = performance.now();
    let status = "network-error";
    try {
      const res = await fetch(url);
      await res.arrayBuffer();
      status = res.status;
    } catch {}
    times.push(performance.now() - t);
    statuses[status] = (statuses[status] || 0) + 1;
  }
}));

times.sort((a, b) => a - b);
const at = (p) => Math.round(times[Math.min(times.length - 1, Math.floor(times.length * p))]);
const seconds = (performance.now() - started) / 1000;
console.log({ url, requests: times.length, perSecond: Math.round(times.length / seconds), p50ms: at(0.5), p95ms: at(0.95), statuses });

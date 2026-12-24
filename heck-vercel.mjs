import { resolve4 } from "node:dns/promises";
import https from "node:https";

const LEGACY_IPS = ["76.76.21.21", "66.33.60.130"];
const TIMEOUT_MS = 8000;

const input = process.argv[2] ?? "protocol-promotions-8s82.vercel.app";
const host = input.trim().replace(/^https?:\/\//i, "").split("/")[0].toLowerCase();

if (!/^([a-z0-9-]+\.)+[a-z]{2,}$/.test(host)) {
  console.error("Invalid hostname. Usage: node check-vercel.mjs example.vercel.app");
  process.exit(1);
}

function probe(ip) {
  return new Promise((done) => {
    const started = Date.now();
    const req = https.request(
      {
        host: ip,
        port: 443,
        method: "HEAD",
        path: "/",
        servername: host,
        headers: { Host: host },
        agent: false,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      },
      (res) => {
        res.resume();
        done({ ip, ok: true, result: `HTTP ${res.statusCode}`, ms: Date.now() - started });
      },
    );
    req.on("error", (err) => {
      const result = err.name === "AbortError" ? "TIMEOUT" : (err.code ?? err.message);
      done({ ip, ok: false, result, ms: Date.now() - started });
    });
    req.end();
  });
}

let resolved = [];
try {
  resolved = await resolve4(host);
} catch (err) {
  console.warn(`DNS lookup failed (${err.code ?? err.message}). Testing older IPs only.`);
}

const ips = [...new Set([...resolved, ...LEGACY_IPS])];
const results = await Promise.all(ips.map(probe));

console.log(`\nHost: ${host}`);
console.table(
  results.map((r) => ({
    ip: r.ip,
    source: resolved.includes(r.ip) ? "current DNS" : "older Vercel IP",
    result: r.result,
    ms: r.ms,
  })),
);

const currentWorks = results.some((r) => r.ok && resolved.includes(r.ip));
const legacyWorks = results.some((r) => r.ok && LEGACY_IPS.includes(r.ip));

if (currentWorks) console.log("Current IPs are reachable from this network. Retest on the network that fails.");
else if (legacyWorks) console.log("Use a custom domain with an A record pointing to 76.76.21.21.");
else console.log("No IP responded. Check your connection, or proxy the domain through Cloudflare.");
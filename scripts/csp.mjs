#!/usr/bin/env node
// After `nuxt build`: give the prerendered page a Content-Security-Policy in .output/public/_headers.
// The page has a few small inline scripts (Nuxt's import map and config, and the theme script from nuxt.config.ts),
// so each is allowed by its SHA-256 hash instead of 'unsafe-inline'. Hashes are taken from the built page, so they
// are right for every build. The policy is set for "/" and "/index.html" only: Cloudflare combines headers from all
// matching _headers rules, and two policies on one response would both be enforced.
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const publicDir = resolve(root, ".output/public");
const html = await readFile(resolve(publicDir, "index.html"), "utf8");

const hashes = [];
for (const m of html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)) {
  const [, attrs, body] = m;
  if (/\ssrc=/.test(attrs) || /type="application\/json"/.test(attrs) || !body) continue;
  hashes.push(`'sha256-${createHash("sha256").update(body, "utf8").digest("base64")}'`);
}
if (!hashes.length) throw new Error("csp.mjs: found no inline scripts in index.html; has the page changed?");

const TURNSTILE = "https://challenges.cloudflare.com";
// Cloudflare Web Analytics, added in nuxt.config.ts: the beacon script, and the endpoint it sends page views to.
const ANALYTICS_SCRIPT = "https://static.cloudflareinsights.com/beacon.min.js";
const ANALYTICS_ENDPOINT = "https://cloudflareinsights.com";
const policy = [
  "default-src 'self'",
  `script-src 'self' ${hashes.join(" ")} ${TURNSTILE} ${ANALYTICS_SCRIPT}`,
  // Vue renders style attributes (people colours, card position), so inline styles stay allowed; scripts do not.
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  `connect-src 'self' ${ANALYTICS_ENDPOINT}`,
  `frame-src ${TURNSTILE}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const headersPath = resolve(publicDir, "_headers");
let current = "";
try { current = await readFile(headersPath, "utf8"); } catch { /* none yet */ }
// Refuse if any existing rule that could match the page already sets a policy (e.g. a "/*" rule from routeRules).
let path = "";
for (const line of current.split("\n")) {
  if (line && !/^\s/.test(line)) path = line.trim();
  else if (/content-security-policy/i.test(line) && (path === "/*" || path === "/" || path === "/index.html"))
    throw new Error(`csp.mjs: _headers rule ${path} already sets a Content-Security-Policy for the page; refusing to add a second.`);
}
const block = ["/", "/index.html"].map((p) => `${p}\n  Content-Security-Policy: ${policy}`).join("\n");
await writeFile(headersPath, (current ? current.trimEnd() + "\n" : "") + block + "\n");
console.log(`csp.mjs: Content-Security-Policy for / with ${hashes.length} script hashes.`);

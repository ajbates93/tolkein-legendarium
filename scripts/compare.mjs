#!/usr/bin/env node
// Side-by-side screenshots of the legacy page and the rebuild, at identical views, plus a panning frame-rate check.
// Usage: node scripts/compare.mjs <rebuild URL, e.g. http://localhost:8787/> [--fps-only]
// Writes tests/screenshots/out/<region>-<theme>.png (legacy left, rebuild right) and prints frame rates and pixel diffs.
import { chromium } from "playwright";
import { alignToLegacy } from "./align.mjs";
import { useLegacyPalette } from "./legacy-palette.mjs";
import { mkdir } from "node:fs/promises";
import { resolve, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
// The rebuild exposes its state to these scripts only when asked, with ?debug=tree.
const url = (() => { const u = new URL(process.argv[2] ?? "http://localhost:8787/"); u.searchParams.set("debug", "tree"); return u.href; })();
const fpsOnly = process.argv.includes("--fps-only");
// Device pixel ratio for the frame-rate test; phones and most laptops are 2 or 3.
const dprArg = process.argv.indexOf("--dpr");
const fpsDpr = dprArg > 0 ? +process.argv[dprArg + 1] : 1;
const outDir = resolve(root, "tests/screenshots/out");
const legacyUrl = pathToFileURL(resolve(root, "legacy/index.html")).href;

const REGIONS = {
  ainur: ["valar", "maia"],
  elves: ["noldor"],
  numenor: ["numenor"],
  "gondor-rohan": ["gondor", "rohan"],
  hobbits: ["hobbit"],
};

const browser = await chromium.launch();

async function open(theme, target, dpr = 1) {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, colorScheme: theme, deviceScaleFactor: dpr });
  const page = await ctx.newPage();
  if (target !== legacyUrl) await useLegacyPalette(page, theme);
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(target);
  await page.evaluate(() => document.fonts.ready);
  if (target === legacyUrl) await page.waitForFunction(() => typeof showRelation === "function");
  else await page.waitForFunction(() => window.__tree && window.__tree.state.stage.w > 0);
  await page.waitForTimeout(300);
  return { page, ctx, errors };
}

// Frame rate while panning continuously for two seconds, measured inside the page.
async function fps(page, legacy) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  const r = await page.evaluate(async (legacy) => {
    const frames = [];
    const pan = (dx, dy) => {
      if (legacy) { tx += dx; ty += dy; apply(); }
      else { const v = window.__tree.state.view; window.__tree.setView({ ...v, tx: v.tx + dx, ty: v.ty + dy }); }
    };
    // Fit the whole tree first: the heaviest case, everything on screen.
    if (legacy) fitBox(box); else { window.__tree.fitAll(); window.__tree.state.dragging = true; }
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const start = performance.now();
    let last = start, i = 0;
    await new Promise((res) => {
      const step = (t) => {
        frames.push(t - last); last = t; i++;
        pan(Math.sin(i / 10) * 6, Math.cos(i / 13) * 6);
        if (t - start < 2000) requestAnimationFrame(step); else res();
      };
      requestAnimationFrame(step);
    });
    if (!legacy) window.__tree.state.dragging = false;
    frames.shift();
    const sorted = [...frames].sort((a, b) => a - b);
    return { fps: frames.length / ((last - start) / 1000), p95: sorted[Math.floor(sorted.length * 0.95)] };
  }, legacy);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
  return r;
}

const report = [];
for (const theme of fpsOnly ? ["light"] : ["light", "dark"]) {
  const L = await open(theme, legacyUrl, fpsOnly ? fpsDpr : 1);
  const R = await open(theme, url, fpsOnly ? fpsDpr : 1);
  if (R.errors.length) console.error("Rebuild page errors:", R.errors);
  const sizes = await Promise.all([
    L.page.evaluate(() => [stage.clientWidth, stage.clientHeight]),
    R.page.evaluate(() => [window.__tree.state.stage.w, window.__tree.state.stage.h]),
  ]);
  // The rebuild's header differs: put its tree area exactly where the legacy one is.
  await alignToLegacy(L.page, R.page, 1400);

  if (theme === "light") {
    const fl = await fps(L.page, true), fr = await fps(R.page, false);
    console.log(`Panning the whole tree at ${fpsOnly ? fpsDpr : 1}x pixel density, CPU throttled 4x: legacy ${fl.fps.toFixed(1)} fps (p95 frame ${fl.p95.toFixed(1)} ms), rebuild ${fr.fps.toFixed(1)} fps (p95 frame ${fr.p95.toFixed(1)} ms)`);
  }
  if (fpsOnly) continue;

  await mkdir(outDir, { recursive: true });
  for (const [name, groups] of Object.entries(REGIONS)) {
    // Take the view from the legacy page and apply it to the rebuild.
    const view = await L.page.evaluate((groups) => {
      select(null);
      fitBox(bbox(N.filter((n) => groups.includes(n.g) && n.kind === "person")), 1);
      return { k, tx, ty };
    }, groups);
    await R.page.evaluate((v) => { window.__tree.select(null); window.__tree.setView(v); }, view);
    await Promise.all([L.page.waitForTimeout(250), R.page.waitForTimeout(250)]);
    const a = await L.page.locator("#stage").screenshot();
    const b = await R.page.locator("#stage").screenshot();
    // Compose side by side and measure the share of pixels that differ noticeably, in a scratch page.
    const cmp = await browser.newPage();
    const diff = await cmp.evaluate(async ([a, b]) => {
      const load = (s) => new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.src = "data:image/png;base64," + s; });
      const [ia, ib] = await Promise.all([load(a), load(b)]);
      const w = ia.width, h = ia.height, c = document.createElement("canvas");
      c.width = w * 2 + 10; c.height = h;
      const x = c.getContext("2d");
      x.fillStyle = "#f0f"; x.fillRect(0, 0, c.width, h);
      x.drawImage(ia, 0, 0); x.drawImage(ib, w + 10, 0);
      const da = x.getImageData(0, 0, w, h).data, db = x.getImageData(w + 10, 0, w, h).data;
      let n = 0;
      for (let i = 0; i < da.length; i += 4) {
        const d = Math.abs(da[i] - db[i]) + Math.abs(da[i + 1] - db[i + 1]) + Math.abs(da[i + 2] - db[i + 2]);
        if (d > 60) n++;
      }
      return { png: c.toDataURL("image/png").split(",")[1], share: n / (w * h) };
    }, [a.toString("base64"), b.toString("base64")]);
    await cmp.close();
    const file = resolve(outDir, `${name}-${theme}.png`);
    await import("node:fs/promises").then((fs) => fs.writeFile(file, Buffer.from(diff.png, "base64")));
    report.push(`${name} ${theme}: ${(diff.share * 100).toFixed(2)}% of pixels differ noticeably -> ${file}`);
  }
  await L.ctx.close();
  await R.ctx.close();
}
await browser.close();
console.log(report.join("\n"));

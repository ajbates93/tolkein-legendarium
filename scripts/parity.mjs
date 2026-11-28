#!/usr/bin/env node
// Phase 5 parity pass: drives the legacy page and the rebuild with real pointer and keyboard input and compares
// what each shows. Usage: node scripts/parity.mjs <rebuild URL, e.g. http://localhost:8787/>
// Prints one line per check and writes screenshots of interaction states to tests/screenshots/out/parity-*.png.
import { chromium, devices } from "playwright";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const url = process.argv[2] ?? "http://localhost:8787/";
const legacyUrl = pathToFileURL(resolve(root, "legacy/index.html")).href;
const outDir = resolve(root, "tests/screenshots/out");
await mkdir(outDir, { recursive: true });

const browser = await chromium.launch();
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  " + detail : ""}`);
};
const close = (a, b, eps = 0.5) => Math.abs(a - b) <= eps;

async function pair(opts, hash = "") {
  const mk = async (target, legacy) => {
    const ctx = await browser.newContext(opts);
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.goto(target + hash);
    await page.evaluate(() => document.fonts.ready);
    if (legacy) await page.waitForFunction(() => typeof showRelation === "function");
    else await page.waitForFunction(() => window.__tree && window.__tree.state.stage.w > 0);
    await page.waitForTimeout(250);
    return { page, ctx, errors, legacy };
  };
  return [await mk(legacyUrl, true), await mk(url, false)];
}

// Page-specific accessors, so each check reads the same thing from both.
const viewOf = (p) => p.page.evaluate((legacy) => (legacy ? { k, tx, ty } : { ...window.__tree.state.view }), p.legacy);
const sameView = (a, b) => close(a.k, b.k, 1e-6) && close(a.tx, b.tx) && close(a.ty, b.ty);
async function nodePoint(p, id) {
  return p.page.evaluate(([id, legacy]) => {
    const st = document.querySelector("#stage").getBoundingClientRect();
    const v = legacy ? { k, tx, ty } : window.__tree.state.view;
    const n = legacy ? ID[id] : window.__tree.tree.byId[id];
    return { x: st.left + n.x * v.k + v.tx, y: st.top + n.y * v.k + v.ty };
  }, [id, p.legacy]);
}
const cardText = (p) => p.page.evaluate(() => { const c = document.querySelector("#card"); return c && !c.hidden ? c.innerText.replace(/\s+/g, " ").trim() : null; });
const cardBox = (p) => p.page.evaluate(() => { const c = document.querySelector("#card"); if (!c || c.hidden) return null; const r = c.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; });
const both = (pp, f) => Promise.all(pp.map(f));
async function shot(pp, name) {
  const [a, b] = await both(pp, (p) => p.page.locator("#stage").screenshot());
  const cmp = await browser.newPage();
  const r = await cmp.evaluate(async ([a, b]) => {
    const load = (s) => new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.src = "data:image/png;base64," + s; });
    const [ia, ib] = await Promise.all([load(a), load(b)]);
    const w = ia.width, h = ia.height, c = document.createElement("canvas");
    c.width = w * 2 + 10; c.height = h;
    const x = c.getContext("2d");
    x.fillStyle = "#f0f"; x.fillRect(0, 0, c.width, h);
    x.drawImage(ia, 0, 0); x.drawImage(ib, w + 10, 0);
    const da = x.getImageData(0, 0, w, h).data, db = x.getImageData(w + 10, 0, w, h).data;
    let n = 0;
    for (let i = 0; i < da.length; i += 4) if (Math.abs(da[i] - db[i]) + Math.abs(da[i + 1] - db[i + 1]) + Math.abs(da[i + 2] - db[i + 2]) > 60) n++;
    return { png: c.toDataURL("image/png").split(",")[1], share: n / (w * h) };
  }, [a.toString("base64"), b.toString("base64")]);
  await cmp.close();
  await writeFile(resolve(outDir, `parity-${name}.png`), Buffer.from(r.png, "base64"));
  return r.share;
}

for (const theme of ["light", "dark"]) {
  console.log(`\n== desktop 1400x900, ${theme} ==`);
  const pp = await pair({ viewport: { width: 1400, height: 900 }, colorScheme: theme, deviceScaleFactor: 1 });
  const [L, R] = pp;
  const t = (s) => `${s} (${theme})`;

  check(t("opening view"), sameView(await viewOf(L), await viewOf(R)));

  // Hover card.
  for (const p of pp) { const pt = await nodePoint(p, "galadriel"); await p.page.mouse.move(pt.x, pt.y); }
  await both(pp, (p) => p.page.waitForTimeout(150));
  let [ta, tb] = await both(pp, cardText);
  check(t("hover card text"), ta === tb && !!ta, ta === tb ? "" : `\n  legacy:  ${ta}\n  rebuild: ${tb}`);
  let [ba, bb] = await both(pp, cardBox);
  check(t("hover card position and size"), JSON.stringify(ba) === JSON.stringify(bb), `${JSON.stringify(ba)} vs ${JSON.stringify(bb)}`);
  for (const p of pp) await p.page.mouse.move(5, 300);
  await both(pp, (p) => p.page.waitForTimeout(100));
  check(t("hover card hides on leave"), (await both(pp, cardText)).every((x) => x === null));

  // Click to select: pinned card, lineage highlight, URL hash.
  for (const p of pp) { const pt = await nodePoint(p, "galadriel"); await p.page.mouse.click(pt.x, pt.y); }
  await both(pp, (p) => p.page.waitForTimeout(200));
  [ta, tb] = await both(pp, cardText);
  check(t("pinned card text"), ta === tb, ta === tb ? "" : `\n  legacy:  ${ta}\n  rebuild: ${tb}`);
  const hashes = await both(pp, (p) => p.page.evaluate(() => location.hash));
  check(t("selecting sets #hash"), hashes[0] === hashes[1] && hashes[0] === "#galadriel", hashes.join(" "));
  check(t("lineage highlight looks the same"), (await shot(pp, `lineage-${theme}`)) < 0.005);

  // Relative button on the card moves to that person.
  for (const p of pp) await p.page.locator("#card dd button", { hasText: "Celebrían" }).first().click();
  await both(pp, (p) => p.page.waitForTimeout(200));
  check(t("relative button selects and centres"), sameView(await viewOf(L), await viewOf(R)) && (await both(pp, cardText)).reduce((a, b) => a === b));

  // How is X related to…?
  for (const p of pp) await p.page.locator("#card .acts button").click();
  [ta, tb] = await both(pp, (p) => p.page.locator("#hint").innerText());
  check(t("comparison hint"), ta.replace(/\s+/g, " ").trim() === tb.replace(/\s+/g, " ").trim(), `${ta} | ${tb}`);
  for (const p of pp) await p.page.evaluate(([legacy]) => legacy ? null : null, [p.legacy]);
  // Pick the second person through the search box, as a visitor would when they are far apart.
  for (const p of pp) {
    await p.page.fill("#q", "aragorn");
    await p.page.locator("#hits button", { hasText: "Aragorn" }).first().click();
  }
  await both(pp, (p) => p.page.waitForTimeout(250));
  [ta, tb] = await both(pp, cardText);
  check(t("relationship card text"), ta === tb && /Aragorn/.test(ta ?? ""), ta === tb ? "" : `\n  legacy:  ${ta}\n  rebuild: ${tb}`);
  check(t("relationship view fits the route"), sameView(await viewOf(L), await viewOf(R)), JSON.stringify(await both(pp, viewOf)));
  check(t("relationship highlight looks the same"), (await shot(pp, `relation-${theme}`)) < 0.005);

  // Escape clears.
  for (const p of pp) await p.page.keyboard.press("Escape");
  await both(pp, (p) => p.page.waitForTimeout(100));
  check(t("Escape closes the card"), (await both(pp, cardText)).every((x) => x === null));

  // Name search.
  for (const p of pp) await p.page.fill("#q", "turin");
  [ta, tb] = await both(pp, (p) => p.page.locator("#hits").innerText());
  check(t("search results, accent-insensitive"), ta === tb && /Túrin/.test(ta), `${ta.replace(/\n/g, " / ")}`);
  for (const p of pp) await p.page.press("#q", "Enter");
  await both(pp, (p) => p.page.waitForTimeout(200));
  check(t("Enter selects the first result"), (await both(pp, (p) => p.page.evaluate(() => location.hash))).every((h) => h === "#turin"));
  for (const p of pp) { await p.page.fill("#q", "zzzz"); }
  [ta, tb] = await both(pp, (p) => p.page.locator("#hits").innerText());
  check(t("search with no match"), ta === tb, ta);
  for (const p of pp) { await p.page.fill("#q", ""); await p.page.keyboard.press("Escape"); }

  // People buttons.
  for (const p of pp) await p.page.locator(".chip", { hasText: "Dwarves" }).click();
  await both(pp, (p) => p.page.waitForTimeout(200));
  check(t("people button zooms to the group"), sameView(await viewOf(L), await viewOf(R)));
  check(t("people button pressed state"), (await both(pp, (p) => p.page.locator('.chip[aria-pressed="true"]').innerText())).reduce((a, b) => a === b));
  check(t("people highlight looks the same"), (await shot(pp, `people-${theme}`)) < 0.005);
  for (const p of pp) await p.page.locator(".chip", { hasText: "Dwarves" }).click();
  check(t("people button toggles off"), (await both(pp, (p) => p.page.locator('.chip[aria-pressed="true"]').count())).every((c) => c === 0));

  // Key.
  for (const p of pp) await p.page.locator(".keybox summary").click();
  [ta, tb] = await both(pp, (p) => p.page.locator(".keybox").innerText());
  check(t("key opens with the same entries"), ta === tb);
  for (const p of pp) await p.page.locator(".keybox summary").click();

  // Zoom buttons and Fit.
  for (const id of ["zin", "zin", "zout", "zfit"]) {
    for (const p of pp) await p.page.click("#" + id);
    check(t(`#${id}`), sameView(await viewOf(L), await viewOf(R)));
  }

  // Timeline.
  for (const p of pp) await p.page.click("#tbtn");
  check(t("timeline opens at the War of the Ring"), (await both(pp, (p) => p.page.locator("#tlab").innerText())).reduce((a, b) => a === b));
  for (const era of ["Trees", "First Age", "Second Age", "Third Age", "Fourth Age"]) {
    for (const p of pp) await p.page.locator(".eras button", { hasText: era }).first().click();
    [ta, tb] = await both(pp, (p) => p.page.locator("#tlab").innerText());
    check(t(`timeline era ${era}`), ta === tb, `${ta} | ${tb}`);
  }
  check(t("timeline dimming looks the same"), (await shot(pp, `timeline-${theme}`)) < 0.005);
  for (const p of pp) {
    const b = await p.page.locator("#tl").boundingBox();
    await p.page.mouse.click(b.x + b.width * 0.3, b.y + b.height / 2);
  }
  [ta, tb] = await both(pp, (p) => p.page.locator("#tlab").innerText());
  check(t("timeline slider"), ta === tb, `${ta} | ${tb}`);
  for (const p of pp) await p.page.click("#tbtn");
  check(t("timeline closes"), (await both(pp, (p) => p.page.locator("#timebar").isHidden())).every(Boolean));

  // Mini-map: click and drag.
  for (const p of pp) {
    const b = await p.page.locator("#mini").boundingBox();
    await p.page.mouse.move(b.x + b.width * 0.7, b.y + b.height * 0.6);
    await p.page.mouse.down();
    await p.page.mouse.move(b.x + b.width * 0.5, b.y + b.height * 0.4, { steps: 5 });
    await p.page.mouse.up();
  }
  check(t("mini-map click and drag"), sameView(await viewOf(L), await viewOf(R)), JSON.stringify(await both(pp, viewOf)));

  // Drag to pan and wheel to zoom.
  for (const p of pp) {
    await p.page.mouse.move(700, 500); await p.page.mouse.down();
    await p.page.mouse.move(600, 420, { steps: 8 }); await p.page.mouse.up();
    await p.page.mouse.move(650, 450); await p.page.mouse.wheel(0, -240);
  }
  await both(pp, (p) => p.page.waitForTimeout(150));
  check(t("drag and wheel"), sameView(await viewOf(L), await viewOf(R)), JSON.stringify(await both(pp, viewOf)));

  // Pointer label: "to Tuor" style jump.
  for (const p of pp) await p.page.evaluate(([legacy]) => { if (legacy) { select(null); k = 1; tx = 0; ty = 0; apply(); } else { window.__tree.select(null); } }, [p.legacy]);
  const lab = await L.page.evaluate(() => { const t = jumps[1]; return { x: +t.getAttribute("x"), y: +t.getAttribute("y"), go: t.dataset.go }; });
  for (const p of pp) {
    await p.page.evaluate(([x, y, legacy]) => {
      const st = document.querySelector("#stage");
      const v = { k: 1, tx: st.clientWidth / 2 - x, ty: st.clientHeight / 2 - y };
      if (legacy) { k = v.k; tx = v.tx; ty = v.ty; apply(); } else window.__tree.setView(v);
    }, [lab.x, lab.y, p.legacy]);
    const st = await p.page.locator("#stage").boundingBox();
    await p.page.mouse.click(st.x + st.width / 2, st.y + st.height / 2 - 4);
  }
  await both(pp, (p) => p.page.waitForTimeout(200));
  check(t(`pointer label jumps to ${lab.go}`), (await both(pp, (p) => p.page.evaluate(() => location.hash))).every((h) => h === "#" + lab.go.replace(/_/g, "-")));

  // Keyboard: the rebuild's off-screen list. The legacy page tabs through SVG nodes.
  await R.page.evaluate(() => window.__tree.select(null));
  await R.page.locator('button[data-id="frodo"]').focus();
  await R.page.waitForTimeout(150);
  check(t("keyboard focus shows the card"), /Frodo/.test((await cardText(R)) ?? ""));
  await R.page.keyboard.press("Enter");
  await R.page.waitForTimeout(150);
  check(t("keyboard Enter selects"), (await R.page.evaluate(() => location.hash)) === "#frodo");

  check(t("no page errors"), pp.every((p) => !p.errors.length), pp.map((p) => p.errors.join("; ")).join(" | "));
  await both(pp, (p) => p.ctx.close());

  // Links: opening a #hash URL selects and centres the person.
  const hp = await pair({ viewport: { width: 1400, height: 900 }, colorScheme: theme }, "#cemendur-g");
  const ok = await both(hp, (p) => p.page.evaluate(() => location.hash));
  const hid = await hp[1].page.evaluate(() => window.__tree.state.selected);
  check(t("#hash link opens the person"), sameView(await viewOf(hp[0]), await viewOf(hp[1])) && (await both(hp, cardText)).reduce((a, b) => a === b) && !!hid, `${ok} selected=${hid}`);
  await both(hp, (p) => p.ctx.close());
}

// Phone layout.
for (const theme of ["light", "dark"]) {
  console.log(`\n== phone 390x844, ${theme} ==`);
  const pp = await pair({ ...devices["iPhone 13"], colorScheme: theme });
  const [L, R] = pp;
  const t = (s) => `${s} (phone, ${theme})`;
  check(t("opening view"), sameView(await viewOf(L), await viewOf(R)));
  const scroll = await both(pp, (p) => p.page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth));
  check(t("no sideways page scroll"), scroll.every((s) => s <= 0), scroll.join(" "));
  const rows = await both(pp, (p) => p.page.evaluate(() => { const c = document.querySelector("#chips"); return [getComputedStyle(c).flexWrap, c.scrollWidth > c.clientWidth]; }));
  check(t("people buttons in one scrolling row"), rows.every(([w, s]) => w === "nowrap" && s), JSON.stringify(rows));
  // Tap whoever is nearest the middle of the opening view.
  const near = await L.page.evaluate(() => {
    const cx = (stage.clientWidth / 2 - tx) / k, cy = (stage.clientHeight / 3 - ty) / k;
    return N.filter((n) => n.kind === "person").sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy))[0].id;
  });
  for (const p of pp) { const pt = await nodePoint(p, near); await p.page.touchscreen.tap(pt.x, pt.y); }
  await both(pp, (p) => p.page.waitForTimeout(200));
  const [ba, bb] = await both(pp, cardBox);
  check(t("card as a bottom sheet"), JSON.stringify(ba) === JSON.stringify(bb) && !!ba, `${JSON.stringify(ba)} vs ${JSON.stringify(bb)}`);
  const [ta, tb] = await both(pp, cardText);
  check(t("tap selects; card text"), ta === tb && !!ta);
  check(t("phone screenshot matches"), (await shot(pp, `phone-${theme}`)) < 0.01);
  check(t("no page errors"), pp.every((p) => !p.errors.length));
  await both(pp, (p) => p.ctx.close());
}

await browser.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks pass.`);
process.exit(failed.length ? 1 : 0);

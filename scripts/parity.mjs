#!/usr/bin/env node
// Phase 5 parity pass: drives the legacy page and the rebuild with real pointer and keyboard input and compares
// what each shows. Usage: node scripts/parity.mjs <rebuild URL, e.g. http://localhost:8787/>
// Prints one line per check and writes screenshots of interaction states to tests/screenshots/out/parity-*.png.
import { chromium, devices } from "playwright";
import { alignToLegacy } from "./align.mjs";
import { useLegacyPalette } from "./legacy-palette.mjs";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
// The rebuild exposes its state to these scripts only when asked, with ?debug=tree.
const url = (() => { const u = new URL(process.argv[2] ?? "http://localhost:8787/"); u.searchParams.set("debug", "tree"); return u.href; })();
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
    if (!legacy) await useLegacyPalette(page, opts.colorScheme ?? "light");
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.goto(target + hash);
    await page.evaluate(() => document.fonts.ready);
    if (legacy) await page.waitForFunction(() => typeof showRelation === "function");
    else await page.waitForFunction(() => window.__tree && window.__tree.state.stage.w > 0);
    await page.waitForTimeout(250);
    return { page, ctx, errors, legacy };
  };
  const pp = [await mk(legacyUrl, true), await mk(url, false)];
  // The rebuild's header is a different height, so give its tree the same area as the legacy page's;
  // every view and tree comparison then holds exactly. (Phone checks test the rebuild's own layout instead.)
  if (opts.viewport && !opts.isMobile) await alignToLegacy(pp[0].page, pp[1].page, opts.viewport.width);
  return pp;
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
const cardBox = (p) => p.page.evaluate(() => { const c = document.querySelector("#card"); if (!c || c.hidden) return null; const r = c.getBoundingClientRect(), st = document.querySelector("#stage").getBoundingClientRect(); return { x: Math.round(r.x - st.x), y: Math.round(r.y - st.y), w: Math.round(r.width), h: Math.round(r.height) }; });
// A point given relative to the stage, in page coordinates for this page.
const stagePoint = async (p, x, y) => { const st = await p.page.locator("#stage").boundingBox(); return { x: st.x + x, y: st.y + y }; };
const both = (pp, f) => Promise.all(pp.map(f));
async function shot(pp, name) {
  // Compare the tree only. The card's text and position have their own exact checks, and its text is drawn from
  // slightly different font files on the two pages (Google's copy and the site's own), which shifts anti-aliasing.
  await both(pp, (p) => p.page.evaluate(() => { const c = document.querySelector("#card"); if (c) c.style.visibility = "hidden"; }));
  const [a, b] = await both(pp, (p) => p.page.locator("#stage").screenshot());
  await both(pp, (p) => p.page.evaluate(() => { const c = document.querySelector("#card"); if (c) c.style.visibility = ""; }));
  const cmp = await browser.newPage();
  const r = await cmp.evaluate(async ([a, b]) => {
    const load = (s) => new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.src = "data:image/png;base64," + s; });
    const [ia, ib] = await Promise.all([load(a), load(b)]);
    // Compare the area both stages share; with the timeline open the two pages' stages differ slightly in height.
    const w = Math.min(ia.width, ib.width), h = Math.min(ia.height, ib.height), c = document.createElement("canvas");
    c.width = w * 2 + 10; c.height = h;
    const x = c.getContext("2d");
    x.fillStyle = "#f0f"; x.fillRect(0, 0, c.width, h);
    x.drawImage(ia, 0, 0); x.drawImage(ib, w + 10, 0);
    const da = x.getImageData(0, 0, w, h).data, db = x.getImageData(w + 10, 0, w, h).data;
    let n = 0;
    // Leave out the mini-map corner: it is anchored to the stage's bottom edge, which can differ by a pixel or two
    // between the pages, and it has its own checks.
    const inMini = (i) => { const p = i / 4, px = p % w, py = Math.floor(p / w); return px < 160 && py > h - 180; };
    for (let i = 0; i < da.length; i += 4) if (!inMini(i) && Math.abs(da[i] - db[i]) + Math.abs(da[i + 1] - db[i + 1]) + Math.abs(da[i + 2] - db[i + 2]) > 60) n++;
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

  // The rebuild opens zoomed in on the top of the chart (names readable); the legacy page opened zoomed out.
  const open0 = await R.page.evaluate(() => {
    const T = window.__tree, v = T.state.view, e = T.tree.byId.eru, sx = e.x * v.k + v.tx, sy = e.y * v.k + v.ty;
    return { k: v.k, eruVisible: sx > 0 && sx < T.state.stage.w && sy > 0 && sy < T.state.stage.h };
  });
  check(t("opens at a readable zoom on Eru Ilúvatar"), open0.k >= 0.8 && open0.eruVisible, JSON.stringify(open0));
  // From here on, start both pages from the legacy page's view so every comparison is like for like.
  await R.page.evaluate((v) => window.__tree.setView(v), await viewOf(L));

  // Hover card.
  for (const p of pp) { const pt = await nodePoint(p, "galadriel"); await p.page.mouse.move(pt.x, pt.y); }
  await both(pp, (p) => p.page.waitForTimeout(150));
  let [ta, tb] = await both(pp, cardText);
  check(t("hover card text"), ta === tb && !!ta, ta === tb ? "" : `\n  legacy:  ${ta}\n  rebuild: ${tb}`);
  let [ba, bb] = await both(pp, cardBox);
  check(t("hover card position and size"), JSON.stringify(ba) === JSON.stringify(bb), `${JSON.stringify(ba)} vs ${JSON.stringify(bb)}`);
  for (const p of pp) await p.page.mouse.move(5, 5);
  await both(pp, (p) => p.page.waitForTimeout(100));
  check(t("hover card hides on leave"), (await both(pp, cardText)).every((x) => x === null));

  // Click to select: pinned card, lineage highlight, URL hash.
  for (const p of pp) { const pt = await nodePoint(p, "galadriel"); await p.page.mouse.click(pt.x, pt.y); }
  await both(pp, (p) => p.page.waitForTimeout(200));
  [ta, tb] = await both(pp, cardText);
  check(t("pinned card text"), ta === tb, ta === tb ? "" : `\n  legacy:  ${ta}\n  rebuild: ${tb}`);
  const hashes = await both(pp, (p) => p.page.evaluate(() => location.hash));
  check(t("selecting sets #hash"), hashes[0] === hashes[1] && hashes[0] === "#galadriel", hashes.join(" "));
  const lshare = await shot(pp, `lineage-${theme}`);
  check(t("lineage highlight looks the same"), lshare < 0.005, `${(lshare * 100).toFixed(2)}% differ`);

  // Relative button on the card moves to that person.
  for (const p of pp) await p.page.locator("#card dd button", { hasText: "Celebrían" }).first().click();
  await both(pp, (p) => p.page.waitForTimeout(200));
  check(t("relative button selects and centres"), sameView(await viewOf(L), await viewOf(R)) && (await both(pp, cardText)).reduce((a, b) => a === b));

  // How is X related to…?
  for (const p of pp) await p.page.locator("#card .acts button").click();
  [ta, tb] = await both(pp, (p) => p.page.locator("#hint").innerText());
  check(t("comparison hint"), ta.replace(/\s+/g, " ").trim() === tb.replace(/\s+/g, " ").trim(), `${ta} | ${tb}`);
  // The rebuild moves the pinned card out of the way while the second person is chosen (the legacy page kept it).
  check(t("card steps aside while choosing the second person"), (await cardText(R)) === null);
  await R.page.click("#hint button");
  check(t("Cancel brings the card back"), /Celebrían/.test((await cardText(R)) ?? ""));
  await R.page.locator("#card .acts button").click();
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

  // People buttons: chips on the legacy page, the Peoples menu in the rebuild.
  const pickPeople = async (p, label, g) => {
    if (p.legacy) return p.page.locator(".chip", { hasText: label }).click();
    await p.page.click("#peoples-btn");
    await p.page.locator(`.menu-panel .chip[data-g="${g}"]`).click();
  };
  for (const p of pp) await pickPeople(p, "Dwarves", "dwarf");
  await both(pp, (p) => p.page.waitForTimeout(200));
  check(t("people button zooms to the group"), sameView(await viewOf(L), await viewOf(R)));
  const pressed = await both(pp, (p) => (p.legacy ? p.page.locator('.chip[aria-pressed="true"]').innerText() : p.page.locator("#peoples-btn").innerText()));
  check(t("chosen people is shown as on"), pressed[1].includes(pressed[0]), pressed.join(" | "));
  check(t("people highlight looks the same"), (await shot(pp, `people-${theme}`)) < 0.005);
  await L.page.locator(".chip", { hasText: "Dwarves" }).click();
  await R.page.click(".menu-clear");
  check(t("people button toggles off"), (await L.page.locator('.chip[aria-pressed="true"]').count()) === 0 && !(await R.page.evaluate(() => window.__tree.state.groupFocus)));
  const sections = await R.page.evaluate(async () => { document.querySelector("#peoples-btn").click(); await new Promise((r) => setTimeout(r, 50)); const n = document.querySelectorAll(".menu-panel .chip").length; document.querySelector("#peoples-btn").click(); return n; });
  check(t("Peoples menu lists all 21 peoples"), sections === 21, String(sections));

  // Key: a details row on the legacy page, the Key menu in the rebuild.
  await L.page.locator(".keybox summary").click();
  await R.page.click("#key-btn");
  // The Silmaril line was reworded on request; every other entry must match.
  [ta, tb] = await both(pp, (p) => p.page.locator(".lines").innerText().then((x) => x.split("\n").filter((l) => !/Silmaril/.test(l) && !/^\d$/.test(l)).join("\n")));
  check(t("key opens with the same entries"), ta === tb, ta === tb ? "" : `\n  legacy:  ${ta}\n  rebuild: ${tb}`);
  await L.page.locator(".keybox summary").click();
  await R.page.keyboard.press("Escape");
  check(t("Escape closes the Key menu"), (await R.page.locator(".menu-panel").count()) === 0);

  // Zoom buttons and Fit.
  for (const id of ["zin", "zin", "zout", "zfit"]) {
    // The rebuild's zoom buttons are hidden while its tree is aligned with the legacy page's, so press them directly.
    for (const p of pp) await p.page.evaluate((id) => document.getElementById(id).click(), id);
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
  const tshare = await shot(pp, `timeline-${theme}`);
  const sh = await both(pp, (p) => p.page.evaluate(() => document.querySelector("#stage").clientHeight));
  check(t("timeline dimming looks the same"), tshare < 0.005, `${(tshare * 100).toFixed(2)}% differ; stage heights ${sh.join(" / ")}`);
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
    const a = await stagePoint(p, 700, 350), b2 = await stagePoint(p, 600, 270), c = await stagePoint(p, 650, 300);
    await p.page.mouse.move(a.x, a.y); await p.page.mouse.down();
    await p.page.mouse.move(b2.x, b2.y, { steps: 8 }); await p.page.mouse.up();
    await p.page.mouse.move(c.x, c.y); await p.page.mouse.wheel(0, -240);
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
  // The tree is one tab stop; arrow keys move between people.
  const tabStops = await R.page.evaluate(() => [...document.querySelectorAll("#stage [tabindex], #stage button, #stage canvas")].filter((e) => e.tabIndex >= 0 && !e.closest("#card") && !e.closest(".zoom")).length);
  check(t("tree is a single tab stop"), tabStops === 1, String(tabStops));
  await R.page.evaluate(() => window.__tree.select("frodo"));
  await R.page.focus("#tree");
  await R.page.keyboard.press("ArrowUp");
  const up = await R.page.evaluate(() => window.__tree.state.hover);
  await R.page.keyboard.press("ArrowDown");
  const back = await R.page.evaluate(() => window.__tree.state.hover);
  await R.page.keyboard.press("ArrowRight");
  const right = await R.page.evaluate(() => window.__tree.state.hover);
  check(t("arrow keys move between people"), ["drogo", "primula"].includes(up) && back === "frodo" && !!right && right !== "frodo", `${up} ${back} ${right}`);
  await R.page.keyboard.press("Enter");
  check(t("Enter on the tree selects the focused person"), (await R.page.evaluate(() => window.__tree.state.selected)) === right);

  check(t("no page errors"), pp.every((p) => !p.errors.length), pp.map((p) => p.errors.join("; ")).join(" | "));
  await both(pp, (p) => p.ctx.close());

  // Links: opening a #hash URL selects and centres the person.
  const hp = await pair({ viewport: { width: 1400, height: 900 }, colorScheme: theme }, "#cemendur-g");
  const ok = await both(hp, (p) => p.page.evaluate(() => location.hash));
  const hid = await hp[1].page.evaluate(() => window.__tree.state.selected);
  check(t("#hash link opens the person"), sameView(await viewOf(hp[0]), await viewOf(hp[1])) && (await both(hp, cardText)).reduce((a, b) => a === b) && !!hid, `${ok} selected=${hid}`);
  await both(hp, (p) => p.ctx.close());
}

// Phone layout. This intentionally differs from the legacy page (more room for the tree, a card that keeps the
// selection in view), so it checks the rebuild's own behaviour and compares only what should still match.
for (const theme of ["light", "dark"]) {
  console.log(`\n== phone 390x844, ${theme} ==`);
  const pp = await pair({ ...devices["iPhone 13"], colorScheme: theme });
  const [L, R] = pp;
  const t = (s) => `${s} (phone, ${theme})`;
  const phoneK = await R.page.evaluate(() => window.__tree.state.view.k);
  check(t("opens at a readable zoom"), phoneK >= 0.7, String(phoneK));
  const stageH = await both(pp, (p) => p.page.evaluate(() => document.querySelector("#stage").getBoundingClientRect().height));
  check(t("tree gets more of the screen than before"), stageH[1] > stageH[0] + 60, `${Math.round(stageH[0])}px -> ${Math.round(stageH[1])}px`);
  const scroll = await both(pp, (p) => p.page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth));
  check(t("no sideways page scroll"), scroll.every((s) => s <= 0), scroll.join(" "));
  await R.page.click("#peoples-btn");
  await R.page.locator('.menu-panel .chip[data-g="hobbit"]').click();
  await R.page.waitForTimeout(300);
  const menuOk = await R.page.evaluate(() => [window.__tree.state.groupFocus, document.documentElement.scrollWidth - innerWidth]);
  check(t("Peoples menu picks a people"), menuOk[0] === "hobbit" && menuOk[1] <= 0, JSON.stringify(menuOk));
  await R.page.click(".menu-clear");

  // Tap someone near the bottom of the view: the card must not end up covering them.
  const target = await R.page.evaluate(() => {
    const T = window.__tree, v = T.state.view, H = T.state.stage.h, W = T.state.stage.w;
    const vis = T.tree.nodes.filter((n) => n.kind === "person").map((n) => ({ id: n.id, sx: n.x * v.k + v.tx, sy: n.y * v.k + v.ty })).filter((n) => n.sx > 40 && n.sx < W - 40 && n.sy > H * 0.6 && n.sy < H - 20);
    return vis.sort((a, b) => b.sy - a.sy)[0]?.id;
  });
  const pt = await nodePoint(R, target);
  await R.page.touchscreen.tap(pt.x, pt.y);
  await R.page.waitForTimeout(300);
  const after = await R.page.evaluate((id) => {
    const T = window.__tree, n = T.tree.byId[id], v = T.state.view, c = document.querySelector("#card");
    const st = document.querySelector("#stage").getBoundingClientRect(), cr = c.getBoundingClientRect();
    return { selected: T.state.selected, nodeBottom: st.top + (n.y + n.h / 2) * v.k + v.ty, nodeTop: st.top + (n.y - n.h / 2) * v.k + v.ty, cardTop: cr.top, cardBottom: cr.bottom, stageBottom: st.bottom, mini: getComputedStyle(document.querySelector("#mini")).display };
  }, target);
  check(t(`tap selects ${target}`), after.selected === target);
  check(t("card is a bottom sheet"), after.cardBottom <= after.stageBottom && after.cardBottom > after.stageBottom - 20);
  check(t("selected person stays visible above the card"), after.nodeBottom <= after.cardTop && after.nodeTop >= 0, JSON.stringify(after));
  check(t("mini-map hides while a card is open"), after.mini === "none");
  const [ta, tb] = await both(pp, async (p) => { await p.page.evaluate(([id, legacy]) => (legacy ? select(id) : window.__tree.select(id)), [target, p.legacy]); await p.page.waitForTimeout(200); return cardText(p); });
  check(t("card text matches the legacy page"), ta === tb && !!ta);

  // A relationship route fits above the card.
  await R.page.evaluate(() => window.__tree.showRelation("gimli", "thorin2"));
  await R.page.waitForTimeout(400);
  const route = await R.page.evaluate(() => {
    const T = window.__tree, v = T.state.view, st = document.querySelector("#stage").getBoundingClientRect(), cr = document.querySelector("#card").getBoundingClientRect();
    const ys = T.relation.value.path.map((i) => st.top + T.tree.byId[i].y * v.k + v.ty);
    return { lowest: Math.max(...ys), cardTop: cr.top };
  });
  check(t("relationship route fits above the card"), route.lowest < route.cardTop, JSON.stringify(route));
  await R.page.evaluate(() => window.__tree.select(null));
  await R.page.waitForTimeout(150);
  check(t("mini-map returns when the card closes"), (await R.page.evaluate(() => getComputedStyle(document.querySelector("#mini")).display)) !== "none");

  // The footer is gone; its text sits behind the (i) button.
  const hasFooter = await R.page.evaluate(() => !!document.querySelector("footer"));
  await R.page.click("#about-btn");
  const about = await R.page.locator(".menu-panel.about").innerText();
  check(t("about text is behind the (i) button"), !hasFooter && about.includes("PotterGandalf117"), about.slice(0, 60));
  await R.page.keyboard.press("Escape");
  check(t("no page errors"), pp.every((p) => !p.errors.length));
  await both(pp, (p) => p.ctx.close());
}

await browser.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks pass.`);
process.exit(failed.length ? 1 : 0);

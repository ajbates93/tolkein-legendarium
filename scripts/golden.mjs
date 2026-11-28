#!/usr/bin/env node
// Records the legacy page's behaviour as golden files for the Nuxt rebuild.
// Usage: node scripts/golden.mjs [path/to/legacy/index.html]
// Writes tests/golden/*.json. Rerunning on the same page must produce identical files.
import { chromium } from "playwright";
import { mkdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const pagePath = resolve(
  root,
  process.argv[2] ?? (existsSync(resolve(root, "legacy/index.html")) ? "legacy/index.html" : "public/index.html"),
);
const outDir = resolve(root, "tests/golden");

// Pairs whose current answers the owner already knows. The script checks these before writing anything.
const KNOWN = [
  ["aragorn", "arwen", "Aragorn is the husband of Arwen."],
  ["feanor", "fingolfin", "Fëanor is Fingolfin's half-brother."],
  ["galadriel", "arwen", "Galadriel is Arwen's grandmother."],
  ["aragorn", "elros", "Aragorn is a distant descendant of Elros"],
  ["turin", "tuor", "Túrin is Tuor's 1st cousin."],
  ["gimli", "thorin2", "Gimli is Thorin II's 3rd cousin once removed."],
  ["eowyn", "theoden", "Éowyn is Théoden's niece."],
  ["gandalf", "frodo", "No family connection is recorded between them."],
  ["elrond", "elros", "Elrond is Elros's brother."],
  ["boromir", "imrahil", "Boromir is Imrahil's nephew."],
  ["aredhel", "earendil", "great-aunt"],
  ["celegorm", "olwe", "They are connected through 5 steps, by marriage as well as blood."],
];
const KNOWN_CHAINS = {
  "aredhel|earendil": ["Aredhel", "sister of Turgon", "father of Idril", "mother of Eärendil"],
  "celegorm|olwe": ["Celegorm", "son of Fëanor", "half-brother of Finarfin", "husband of Eärwen", "daughter of Olwë"],
};

const LINEAGE_IDS = [
  "aragorn", "arwen", "elrond", "galadriel", "feanor", "fingolfin", "finwe", "luthien", "beren", "turin",
  "hurin", "earendil", "elros", "isildur", "theoden", "eomer", "frodo", "bilbo", "thorin2", "denethor2",
];

// Years spread across all ages, as the legacy page writes them.
const YEARS = ["Y1100", "Y1497", "F1", "F465", "F540", "S1700", "S3441", "T1640", "T3019", "Q61"];

// Small seeded generator so the extra pairs are the same on every run.
function rng(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
// Keep runs deterministic and offline: drop the web fonts.
await page.route(/^https?:\/\//, (r) => r.abort());
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
await page.goto(pathToFileURL(pagePath).href);
await page.waitForFunction(() => typeof showRelation === "function");
if (errors.length) throw new Error("Legacy page threw: " + errors.join("\n"));

// ---------- drawn geometry, before any interaction reorders the SVG ----------
const render = await page.evaluate(() => {
  const attrs = (e, names) => Object.fromEntries(names.map((n) => [n, e.getAttribute(n)]));
  const E = [...document.querySelectorAll("#edges path.e")];
  E.forEach((e, i) => (e._gi = i));
  const edges = E.map((e) => ({
    d: e.getAttribute("d"),
    cls: e.getAttribute("class").replace(/^e ?/, ""),
    ids: e._ids ?? null,
    fam: e._fam ?? null,
  }));
  const blobs = [...document.querySelectorAll("#blobs rect")].map((r) => attrs(r, ["x", "y", "width", "height", "rx", "style"]));
  const nodes = N.map((n) => {
    const g = n.el;
    return {
      id: n.id,
      cls: g.getAttribute("class"),
      rect: attrs(g.querySelector("rect"), ["x", "y", "width", "height", "rx"]),
      texts: [...g.querySelectorAll("text")].map((t) => ({ ...attrs(t, ["x", "y", "class"]), text: t.textContent })),
      fate: g.querySelector("path.fate") ? attrs(g.querySelector("path.fate"), ["class", "d"]) : null,
      circles: [...g.querySelectorAll("circle")].map((c) => attrs(c, ["cx", "cy", "r", "class"])),
    };
  });
  const jumpLabels = jumps.map((t) => ({ ...attrs(t, ["x", "y", "text-anchor", "data-go"]), text: t.textContent, ids: t._ids }));
  const notes = [...document.querySelectorAll("#nodes text.note")].map((t) => ({ ...attrs(t, ["x", "y", "class", "text-anchor"]), text: t.textContent }));
  return { edges, blobs, nodes, jumps: jumpLabels, notes };
});

// What paint() lights up: node ids, edge indices (into render.edges), the parent stubs and pointer labels.
const litState = () =>
  page.evaluate(() => ({
    nodes: N.filter((n) => n.el.classList.contains("on")).map((n) => n.id).sort(),
    edges: [...document.querySelectorAll("#edges path.e.on:not(.stub)")].filter((e) => e._gi != null).map((e) => e._gi).sort((a, b) => a - b),
    stubs: [...document.querySelectorAll("#edges path.stub")].map((e) => e.getAttribute("d")).sort(),
    jumps: jumps.map((t, i) => (t.classList.contains("on") ? i : -1)).filter((i) => i >= 0),
    focus: document.querySelector("#world").classList.contains("focus"),
  }));

// ---------- data dump ----------
const data = await page.evaluate(() => {
  // Plain copy that drops DOM references and keeps Infinity readable.
  const plain = (v, depth = 0) => {
    if (v === Infinity) return "Infinity";
    if (v === -Infinity) return "-Infinity";
    if (v === null || typeof v !== "object") return typeof v === "function" ? undefined : v;
    if (v instanceof Node) return undefined;
    if (v instanceof Set) return [...v].map((x) => plain(x, depth + 1));
    if (Array.isArray(v)) return v.map((x) => plain(x, depth + 1));
    const o = {};
    for (const k of Object.keys(v).sort()) {
      const x = plain(v[k], depth + 1);
      if (x !== undefined) o[k] = x;
    }
    return o;
  };
  const per = {};
  N.forEach((n) => {
    per[n.id] = {
      parents: parents[n.id], kids: kids[n.id], spouses: spouses[n.id], betrothed: betrothed[n.id],
      fore: fore[n.id], heirs: heirs[n.id], siblings: siblings(n.id),
    };
  });
  return plain({
    nodes: N, relations: per,
    tables: { GROUPS, GORDER, M, F, HID, HIDM, K, FAR, J, NOTES, DT, MARK, FATE, GEN, LIFE, DEF },
  });
});

// ---------- relationship pairs ----------
const people = data.nodes.filter((n) => n.kind === "person").map((n) => n.id).sort();
const rel = data.relations;
const rand = rng(20261128);
const pick = (arr) => arr[Math.floor(rand() * arr.length)];
const pairs = KNOWN.map(([a, b]) => [a, b]);
const have = new Set(pairs.map((p) => p.join("|")));
const add = (a, b) => {
  const k = a + "|" + b;
  if (a && b && a !== b && !have.has(k)) { have.add(k); pairs.push([a, b]); }
};
// Close relations: these exercise each kinship term and the half-sibling rule.
for (let i = 0; i < 24; i++) {
  const a = pick(people), r = rel[a];
  const gp = r.parents.flatMap((p) => rel[p].parents);
  const cousins = r.parents.flatMap((p) => rel[p].siblings).flatMap((u) => rel[u].kids);
  const kind = i % 6;
  const cand = [r.siblings, r.spouses.concat(r.betrothed), gp, cousins, r.parents.flatMap((p) => rel[p].siblings), r.kids.flatMap((k) => rel[k].kids)][kind];
  if (cand.length) add(a, pick(cand)); else i--;
}
// Far relations and strangers.
while (pairs.length < 80) add(pick(people), pick(people));

const relationships = [];
for (const [a, b] of pairs) {
  relationships.push(await page.evaluate(([a, b]) => {
    showRelation(a, b);
    const card = document.querySelector("#card");
    const out = {
      a, b,
      heading: card.querySelector("h2").textContent,
      headline: card.querySelector("p strong").textContent,
      paragraphs: [...card.querySelectorAll("p:not(.hint)")].map((p) => p.textContent),
      chain: [...card.querySelectorAll("ol.chain li")].map((li) => ({
        step: li.querySelector("span")?.textContent ?? "",
        id: li.querySelector("button").dataset.go,
        name: li.querySelector("button").textContent,
      })),
      highlighted: [...relSet].sort(),
      overlays: relOver.map((e) => ({ d: e.getAttribute("d"), ids: e._ids })),
    };
    select(null);
    return out;
  }, [a, b]));
}

// ---------- lineage ----------
const lineage = {};
for (const id of LINEAGE_IDS) {
  lineage[id] = await page.evaluate((id) => {
    select(id);
    const on = N.filter((n) => n.el.classList.contains("on")).map((n) => n.id).sort();
    const set = [...lineage(id)].sort();
    select(null);
    return { lineage: set, highlightedNodes: on };
  }, id);
}

// ---------- timeline ----------
const timeline = await page.evaluate((years) => {
  document.querySelector("#tbtn").click();
  const out = years.map((y) => {
    tl.value = ABS(y);
    paintTime();
    return {
      year: y, abs: ABS(y), label: tlab.textContent,
      shown: N.filter((n) => n.kind === "person" && !n.gone).length,
      hidden: N.filter((n) => n.gone).map((n) => n.id).sort(),
    };
  });
  document.querySelector("#tbtn").click();
  const spans = {};
  N.filter((n) => n.kind === "person").forEach((n) => {
    spans[n.id] = { t0: n.t0 === Infinity ? "Infinity" : n.t0, t1: n.t1 === Infinity ? "Infinity" : n.t1 };
  });
  return { years: out, spans };
}, YEARS);

// ---------- cards (includes every date line) ----------
const cards = await page.evaluate(() => {
  const card = document.querySelector("#card");
  const out = {};
  N.forEach((n) => {
    fill(n, true);
    out[n.id] = {
      name: card.querySelector("h2").textContent,
      aka: card.querySelector(".aka")?.textContent ?? null,
      meta: [...card.querySelectorAll(".meta span")].map((s) => s.textContent),
      title: card.querySelector("p strong")?.textContent ?? null,
      dates: card.querySelector(".dates")?.textContent ?? null,
      relatives: [...card.querySelectorAll("dl dt")].map((dt) => ({
        label: dt.textContent,
        ids: [...dt.nextElementSibling.querySelectorAll("button")].map((b) => b.dataset.go),
      })),
    };
  });
  select(null);
  return out;
});
const dates = Object.fromEntries(Object.entries(cards).filter(([, c]) => c.dates).map(([id, c]) => [id, c.dates]));

// ---------- highlight states ----------
const highlight = { lineage: {}, relationships: {}, groups: {}, timelineEdges: {} };
for (const id of LINEAGE_IDS) {
  await page.evaluate((id) => select(id), id);
  highlight.lineage[id] = await litState();
  await page.evaluate(() => select(null));
}
for (const [a, b] of pairs) {
  await page.evaluate(([a, b]) => showRelation(a, b), [a, b]);
  highlight.relationships[a + "|" + b] = await litState();
  await page.evaluate(() => select(null));
}
for (const g of data.tables.GORDER) {
  await page.evaluate((g) => document.querySelector(`.chip[data-g="${g}"]`).click(), g);
  highlight.groups[g] = await litState();
  await page.evaluate((g) => document.querySelector(`.chip[data-g="${g}"]`).click(), g);
}
highlight.timelineEdges = await page.evaluate((years) => {
  document.querySelector("#tbtn").click();
  const out = {};
  for (const y of years) {
    tl.value = ABS(y);
    paintTime();
    out[y] = [...document.querySelectorAll("#edges path.e.gone")].filter((e) => e._gi != null).map((e) => e._gi).sort((a, b) => a - b);
  }
  document.querySelector("#tbtn").click();
  return out;
}, YEARS);

await browser.close();

// ---------- check the known answers before writing ----------
const fails = [];
for (const [a, b, want] of KNOWN) {
  const r = relationships.find((x) => x.a === a && x.b === b);
  const text = r.paragraphs.join(" ");
  if (!text.includes(want)) fails.push(`${a}/${b}: wanted "${want}", got "${text}"`);
  const chain = KNOWN_CHAINS[a + "|" + b];
  if (chain) {
    const got = r.chain.map((c) => (c.step ? c.step + " " : "") + c.name);
    if (got.join(" / ") !== chain.join(" / ")) fails.push(`${a}/${b} chain: wanted ${chain.join(" / ")}, got ${got.join(" / ")}`);
  }
}
const ar = relationships.find((x) => x.a === "aragorn" && x.b === "arwen");
if (!/Eärendil/.test(ar.paragraphs.join(" "))) fails.push("aragorn/arwen: expected a distant-kin line naming Eärendil");
if (fails.length) {
  console.error("Known answers do not match the legacy page:\n" + fails.join("\n"));
  process.exit(1);
}

await mkdir(outDir, { recursive: true });
const write = (name, v) => writeFile(resolve(outDir, name), JSON.stringify(v, null, 1) + "\n");
await Promise.all([
  write("data.json", data),
  write("relationships.json", relationships),
  write("lineage.json", lineage),
  write("timeline.json", timeline),
  write("cards.json", cards),
  write("dates.json", dates),
  write("render.json", render),
  write("highlight.json", highlight),
]);
console.log(
  `Recorded ${data.nodes.length} nodes, ${relationships.length} pairs, ${Object.keys(lineage).length} lineages, ` +
  `${timeline.years.length} timeline years, ${Object.keys(dates).length} date lines. All ${KNOWN.length} known answers match.`,
);

#!/usr/bin/env node
// One-off: pulls the data tables out of the running legacy page into data/*.json.
// Usage: node scripts/extract-data.mjs [path/to/legacy/index.html]
// It reads the tables after the page has run, because several are built by code
// (chain(...), .push(...), the reign block that appends to DT, the fate and Silmaril assignments).
// Only authored fields are kept. Fields the page computes (box size, parsed dates, timeline spans,
// draw-time bus positions) are left to the ported logic in app/utils.
import { chromium } from "playwright";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const pagePath = resolve(root, process.argv[2] ?? "legacy/index.html");
const outDir = resolve(root, "data");

const browser = await chromium.launch();
const page = await browser.newPage();
await page.route(/^https?:\/\//, (r) => r.abort());
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
await page.goto(pathToFileURL(pagePath).href);
await page.waitForFunction(() => typeof showRelation === "function");
if (errors.length) throw new Error("Legacy page threw: " + errors.join("\n"));

const out = await page.evaluate(() => {
  const NODE_FIELDS = ["id", "kind", "name", "sub", "g", "sex", "x", "y", "title", "bio", "aka", "tags", "king", "sil", "fate"];
  const node = (n) => {
    const o = {};
    for (const k of NODE_FIELDS) if (n[k] !== undefined) o[k] = n[k];
    return o;
  };
  // Families get _bus and _fam style fields at draw time; drop anything starting with "_".
  const authored = (o) => Object.fromEntries(Object.entries(o).filter(([k]) => !k.startsWith("_")));
  // The page overwrites born for the first Elves to place them on the timeline; that is logic, not data.
  return {
    people: N.map(node),
    groups: { groups: GROUPS, order: GORDER },
    links: {
      marriages: M,
      families: F.map(authored),
      hiddenFamilies: HID.map(authored),
      hiddenMarriages: HIDM,
      links: K,
      far: FAR,
      jumps: J,
    },
    dates: DT,
    notes: NOTES,
  };
});
await browser.close();

await mkdir(outDir, { recursive: true });
const write = (name, v) => writeFile(resolve(outDir, name), JSON.stringify(v, null, 1) + "\n");
await Promise.all([
  write("people.json", out.people),
  write("groups.json", out.groups),
  write("links.json", out.links),
  write("dates.json", out.dates),
  write("notes.json", out.notes),
]);
console.log(
  `Wrote ${out.people.length} nodes, ${Object.keys(out.groups.groups).length} groups, ` +
  `${out.links.families.length} families, ${Object.keys(out.dates).length} date entries, ${out.notes.length} notes.`,
);

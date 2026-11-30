// Phase 3: the ported pure functions must reproduce every golden file recorded from the legacy page.
// They run against the frozen legacy data (tests/legacy-dataset.ts), not data/*.json, which is edited over time.
// If one of these fails, the port is wrong, not the golden file.
import { describe, expect, it } from "vitest";
import { legacyDataset as dataset } from "./legacy-dataset";
import { buildTree, lineage, siblings } from "../app/utils/tree";
import { relate, partsText } from "../app/utils/relations";
import { absLabel, ABS } from "../app/utils/dates";
import { buildEdges, buildJumps, glyph } from "../app/utils/geometry";
import { goneAt, groupSet, lit } from "../app/utils/highlight";
import { isGone } from "../app/utils/timeline";
import { cardInfo } from "../app/utils/card";
import { searchNames } from "../app/utils/search";
import { idFromHash, slug } from "../app/utils/hash";
import gData from "./golden/data.json";
import gRel from "./golden/relationships.json";
import gLineage from "./golden/lineage.json";
import gTime from "./golden/timeline.json";
import gCards from "./golden/cards.json";
import gDates from "./golden/dates.json";
import gRender from "./golden/render.json";
import gLit from "./golden/highlight.json";

const tree = buildTree(dataset);
const edges = buildEdges(tree);
const jumps = buildJumps(tree);
// Deliberate differences from the legacy page. It only counted siblings listed in the same family record, so
// people drawn apart from their siblings (Éowyn from Éomer) lost them. These are the only cards this changes.
const SIBLINGS: Record<string, string[]> = {
  magor: ["adanel"], adanel: ["magor"],
  artamir: ["faramir_p", "firiel"], faramir_p: ["artamir", "firiel"], firiel: ["artamir", "faramir_p"],
  eomer: ["eowyn"], eowyn: ["eomer"],
};
// It also gave only one blood tie. Túrin and Tuor are related through both their fathers and their mothers.
const SECOND_TIE: Record<string, string> = { "turin|tuor": "Also Tuor's 2nd cousin, through Bregolas." };
const inf = (v: number | undefined) => (v === Infinity ? "Infinity" : v);
const s = (v: number) => String(v);

describe("tree model", () => {
  it("derives box sizes, dates and spans like the legacy page", () => {
    const got = tree.nodes.map((n) => ({ id: n.id, w: n.w, h: n.h, born: n.born, died: n.died, dates: n.dates, t0: inf(n.t0), t1: inf(n.t1) }));
    const want = gData.nodes.map((n: any) => ({ id: n.id, w: n.w, h: n.h, born: n.born, died: n.died, dates: n.dates, t0: n.t0, t1: n.t1 }));
    expect(got).toEqual(want);
  });

  it("builds the relation maps", () => {
    const got = Object.fromEntries(tree.nodes.map((n) => [n.id, {
      parents: tree.parents[n.id], kids: tree.kids[n.id], spouses: tree.spouses[n.id], betrothed: tree.betrothed[n.id],
      fore: tree.fore[n.id], heirs: tree.heirs[n.id], siblings: siblings(tree, n.id),
    }]));
    const want = Object.fromEntries(Object.entries(gData.relations).map(([id, r]) => [id, id in SIBLINGS ? { ...r, siblings: SIBLINGS[id] } : r]));
    expect(got).toEqual(want);
  });
});

describe("lineage", () => {
  for (const [id, g] of Object.entries(gLineage)) {
    it(id, () => expect([...lineage(tree, id)].sort()).toEqual(g.lineage));
  }
});

describe("relationship finder", () => {
  for (const g of gRel) {
    it(`${g.a} and ${g.b}`, () => {
      const r = relate(tree, g.a, g.b);
      expect(`${tree.byId[g.a]!.name} and ${tree.byId[g.b]!.name}`).toBe(g.heading);
      expect(partsText(tree, r.headline)).toBe(g.headline);
      expect([r.headline, ...r.more].map((p) => partsText(tree, p))).toEqual([...g.paragraphs, ...(SECOND_TIE[`${g.a}|${g.b}`] ? [SECOND_TIE[`${g.a}|${g.b}`]] : [])]);
      expect(r.chain.map((c) => ({ step: c.step, id: c.id, name: tree.byId[c.id]!.name }))).toEqual(g.chain);
      expect([...r.highlight].sort()).toEqual(g.highlighted);
      expect(r.overlays).toEqual(g.overlays);
    });
  }
});

describe("timeline", () => {
  it("estimates spans", () => {
    const got = Object.fromEntries(tree.nodes.filter((n) => n.kind === "person").map((n) => [n.id, { t0: inf(n.t0), t1: inf(n.t1) }]));
    expect(got).toEqual(gTime.spans);
  });
  for (const y of gTime.years) {
    it(y.year, () => {
      const t = ABS(y.year);
      expect(t).toBe(y.abs);
      const shown = tree.nodes.filter((n) => n.kind === "person" && !isGone(n, t)).length;
      expect(shown).toBe(y.shown);
      expect(`${absLabel(t)} · ${shown} shown`).toBe(y.label);
      expect([...goneAt(tree, edges, t).nodes].sort()).toEqual(y.hidden);
      expect([...goneAt(tree, edges, t).edges].sort((a, b) => a - b)).toEqual((gLit.timelineEdges as Record<string, number[]>)[y.year]);
    });
  }
});

describe("cards", () => {
  it("match for every node", () => {
    // The Silmaril badge was reworded at the owner's request ("Held all three Silmarils (2nd holder of each)"
    // instead of "Silmaril: 2nd to hold it"); everything else on every card still matches the legacy page.
    const notSil = (m: string) => !m.startsWith("Silmaril:");
    const got = Object.fromEntries(tree.nodes.map((n) => {
      const c = cardInfo(tree, n);
      return [n.id, { name: c.name, aka: c.aka, meta: [...c.meta, ...(c.fate ? [c.fate] : [])], title: c.title, dates: c.dates, relatives: c.relatives }];
    }));
    // Relatives are listed in a fixed order, so the corrected siblings go after the last of these labels.
    const before = ["Parents", "Forebear", "Spouse", "Beloved"];
    const withSiblings = (id: string, rel: { label: string; ids: string[] }[]) => {
      if (!(id in SIBLINGS)) return rel;
      const rest = rel.filter((r) => r.label !== "Siblings");
      return [...rest.filter((r) => before.includes(r.label)), { label: "Siblings", ids: SIBLINGS[id] }, ...rest.filter((r) => !before.includes(r.label))];
    };
    const want = Object.fromEntries(Object.entries(gCards).map(([id, c]) => [id, { ...c, meta: c.meta.filter(notSil), relatives: withSiblings(id, c.relatives) }]));
    expect(got).toEqual(want);
  });
  it("Silmaril badges say which jewels and in what order", () => {
    const badge = (id: string) => cardInfo(tree, tree.byId[id]!).silmaril;
    expect(badge("feanor")).toEqual({ jewels: [0, 1, 2], text: "Held all three Silmarils (1st holder of each)" });
    expect(badge("melkor")).toEqual({ jewels: [0, 1, 2], text: "Held all three Silmarils (2nd holder of each)" });
    expect(badge("eonwe")).toEqual({ jewels: [0, 2], text: "Held two Silmarils (3rd holder of each)" });
    expect(badge("beren")).toEqual({ jewels: [1], text: "Held a Silmaril twice (3rd and 6th holder)" });
    expect(badge("earendil")).toEqual({ jewels: [1], text: "Held a Silmaril (10th holder)" });
    expect(badge("frodo")).toBeNull();
    // Every holder in the legacy data gets a badge, and nobody else does.
    const holders = Object.entries(gCards).filter(([, c]) => c.meta.some((m) => m.startsWith("Silmaril:"))).map(([id]) => id).sort();
    expect(tree.nodes.filter((n) => badge(n.id)).map((n) => n.id).sort()).toEqual(holders);
  });
  it("date lines", () => {
    expect(Object.fromEntries(tree.nodes.filter((n) => n.dates).map((n) => [n.id, n.dates]))).toEqual(gDates);
  });
});

describe("geometry", () => {
  it("edges", () => expect(edges).toEqual(gRender.edges));

  it("glows behind people", () => {
    const got = tree.nodes.flatMap((n) => {
      const b = glyph(n).blob;
      return b ? [{ x: s(b.x), y: s(b.y), width: s(b.w), height: s(b.h), rx: s(b.r), style: `--c:var(--g-${n.g})` }] : [];
    });
    expect(got).toEqual(gRender.blobs);
  });

  it("boxes, text and markers", () => {
    const got = tree.nodes.map((n) => {
      const g = glyph(n);
      return {
        id: n.id,
        cls: "node " + (n.kind === "clan" ? "clan" : n.sex) + (n.kind === "person" && n.king ? " king" : ""),
        rect: { x: s(g.box.x), y: s(g.box.y), width: s(g.box.w), height: s(g.box.h), rx: s(g.box.r) },
        texts: [
          ...g.texts.map((t) => ({ x: s(t.x), y: s(t.y), class: t.sub ? "sub" : null, text: t.text })),
          ...g.sils.map((c) => ({ x: s(c.cx), y: s(c.cy + 3), class: "siln", text: s(c.order) })),
        ],
        fate: g.fate ? { class: "fate " + g.fate.kind, d: g.fate.d } : null,
        circles: [
          ...g.marks.map((c) => ({ cx: s(c.cx), cy: s(c.cy), r: s(c.r), class: "mk mk-" + c.mark })),
          ...g.sils.map((c) => ({ cx: s(c.cx), cy: s(c.cy), r: s(c.r), class: "sil sil-" + c.jewel })),
        ],
      };
    });
    expect(got).toEqual(gRender.nodes);
  });

  it("pointer labels", () => {
    expect(jumps.map((j) => ({ x: s(j.x), y: s(j.y), "text-anchor": j.anchor, "data-go": j.go, text: j.text, ids: j.ids }))).toEqual(gRender.jumps);
  });

  it("captions", () => {
    expect(tree.notes.map(([x, y, text, cls]) => ({ x: s(x), y: s(y), class: "note " + cls, "text-anchor": cls ? "start" : "middle", text }))).toEqual(gRender.notes);
  });
});

describe("highlighting", () => {
  const view = (set: Set<string>) => {
    const l = lit(tree, edges, jumps, set);
    return { nodes: [...l.nodes].sort(), edges: [...l.edges].sort((a, b) => a - b), stubs: [...l.stubs].sort(), jumps: [...l.jumps], focus: true };
  };
  for (const [id, g] of Object.entries(gLit.lineage)) it(`lineage ${id}`, () => expect(view(lineage(tree, id))).toEqual(g));
  for (const [key, g] of Object.entries(gLit.relationships)) {
    it(`relationship ${key}`, () => {
      const [a, b] = key.split("|") as [string, string];
      expect(view(new Set(relate(tree, a, b).highlight))).toEqual(g);
    });
  }
  for (const [grp, g] of Object.entries(gLit.groups)) it(`people ${grp}`, () => expect(view(groupSet(tree, grp))).toEqual(g));
});

describe("search and links", () => {
  it("matches without accents and ranks by position then length", () => {
    expect(searchNames(tree.nodes, "luthien")[0]!.id).toBe("luthien");
    expect(searchNames(tree.nodes, "EOWYN").map((n) => n.id)).toContain("eowyn");
    expect(searchNames(tree.nodes, "morgoth").map((n) => n.id)).toContain("melkor");
    expect(searchNames(tree.nodes, "   ")).toEqual([]);
  });
  it("round-trips ids through the hash", () => {
    const has = (id: string) => id in tree.byId;
    for (const n of tree.nodes) expect(idFromHash("#" + slug(n.id), has)).toBe(n.id);
    expect(idFromHash("#nobody", has)).toBeNull();
  });
});

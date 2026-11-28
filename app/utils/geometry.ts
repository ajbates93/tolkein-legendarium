// Line and glyph geometry, ported exactly from the legacy drawing code. Paths are SVG path data,
// which the Canvas renderer draws with Path2D. Order matters: edges are listed in the legacy draw order
// (marriages, families, other links, pointer stubs), and highlight tests refer to them by index.
import type { Tree, TreeNode } from "./tree";
import { bottom, top } from "./tree";

export type EdgeClass = "" | "m1" | "m2" | "bet" | "dot" | "tutor" | "create";

export interface Edge {
  d: string;
  cls: EdgeClass;
  /** Lit when every id is in the highlight set. Null for parent-to-child lines, which use fam. */
  ids: string[] | null;
  /** Parent-to-child line: [parents, child]. Lit when the child and at least one parent are highlighted. */
  fam: [string[], string] | null;
}

export function buildEdges(tree: Tree): Edge[] {
  const ID = tree.byId, out: Edge[] = [];
  const edge = (d: string, cls: EdgeClass, ids: string[] | null, fam: [string[], string] | null = null) => out.push({ d, cls, ids, fam });

  for (const [a, b, t] of tree.links.marriages) {
    let A = ID[a]!, B = ID[b]!;
    if (A.x > B.x) [A, B] = [B, A];
    const d = t === "under" ? `M${A.x},${bottom(A)}v12H${B.x}v-12` : `M${A.x + A.w / 2},${A.y}H${B.x - B.w / 2}`;
    if (t === "bet") edge(d, "bet", [a, b]);
    else { edge(d, "m1", [a, b]); edge(d, "m2", [a, b]); }
  }

  for (const f of tree.families) {
    const ps = f.p.map((i) => ID[i]!), cs = f.c.map((i) => ID[i]!), bus = f.busY;
    if (!ps.length) {
      const xs = cs.map((n) => n.x), cl: EdgeClass = f.solid ? "" : "dot";
      edge(`M${Math.min(...xs)},${bus}H${Math.max(...xs)}`, cl, f.c);
      for (const ch of cs) edge(`M${ch.x},${bus}V${top(ch)}`, cl, [ch.id]);
      continue;
    }
    const sx = ps.length > 1 ? (ps[0]!.x + ps[1]!.x) / 2 : ps[0]!.x, sy = ps.length > 1 ? ps[0]!.y : bottom(ps[0]!);
    for (const ch of cs) {
      const d = f.via
        ? `M${sx},${sy}V${f.via[1]}H${f.via[0]}V${bus}H${ch.x}V${top(ch)}`
        : Math.abs(ch.x - sx) < 1 ? `M${sx},${sy}V${top(ch)}` : `M${sx},${sy}V${bus}H${ch.x}V${top(ch)}`;
      edge(d, "", null, [f.p, ch.id]);
    }
  }

  for (const [a, b, t] of tree.links.links) {
    const B = ID[b]!;
    let x1: number, y1: number, ids: string[];
    if (a.includes("+")) {
      const [u, v] = a.split("+").map((i) => ID[i]!) as [TreeNode, TreeNode];
      x1 = (u.x + v.x) / 2; y1 = u.y; ids = [u.id, v.id, b];
    } else {
      const A = ID[a]!;
      x1 = A.x; y1 = bottom(A); ids = [a, b];
    }
    let d: string;
    if (t === "kin") { const A = ID[a]!; d = `M${A.x},${top(A)}V${B.y}H${B.x - B.w / 2}`; }
    else if (t === "desc") { const A = ID[a]!; d = `M${A.x - A.w / 2},${A.y}H${B.x}V${top(B)}`; }
    else if (t === "descR") { const A = ID[a]!; d = `M${A.x + A.w / 2},${A.y}H${B.x}V${top(B)}`; }
    else if (a === "mahtan") {
      // Mahtan taught Fëanor: a hand-shaped curve that clears the boxes between them.
      const x2 = B.x - B.w / 4, y2 = top(B);
      d = `M${x1},${y1}C${x1 + 10},${y1 + 60} ${x2 - 70},${y2 - 60} ${x2},${y2}`;
    } else if (t === "tutor" || t === "create") {
      const y2 = top(B), ym = (y1 + y2) / 2;
      d = `M${x1},${y1}C${x1},${ym} ${B.x},${ym} ${B.x},${y2}`;
    } else {
      const y2 = top(B), ym = y1 + 18;
      d = Math.abs(x1 - B.x) < 1 ? `M${x1},${y1}V${y2}` : `M${x1},${y1}V${ym}H${B.x}V${y2}`;
    }
    edge(d, t === "tutor" ? "tutor" : t === "create" ? "create" : "dot", ids);
  }

  for (const j of buildJumps(tree)) edge(j.stub, "dot", j.ids);
  return out;
}

export interface JumpLabel {
  /** Short dotted stub from the box. */
  stub: string;
  x: number;
  y: number;
  anchor: "middle" | "start" | "end";
  /** Person the label jumps to. */
  go: string;
  text: string;
  ids: string[];
}

export function buildJumps(tree: Tree): JumpLabel[] {
  const ID = tree.byId;
  return tree.links.jumps.map(([src, dir, to, text]) => {
    const pair = src.includes("+");
    let x: number, y0: number, ids: string[];
    if (pair) {
      const [u, v] = src.split("+").map((i) => ID[i]!) as [TreeNode, TreeNode];
      x = (u.x + v.x) / 2; y0 = u.y; ids = [u.id, v.id];
    } else {
      const A = ID[src]!;
      x = A.x; y0 = dir === "up" ? top(A) : bottom(A); ids = [src];
    }
    let stub: string, tx: number, ty: number, anchor: JumpLabel["anchor"] = "middle";
    if (dir === "down") { const y1 = y0 + (pair ? 29 : 14); stub = `M${x},${y0}V${y1}`; tx = x; ty = y1 + 12; }
    else if (dir === "up") { stub = `M${x},${y0}V${y0 - 14}`; tx = x; ty = y0 - 19; }
    else if (dir === "left") { const A = ID[src]!; stub = `M${A.x - A.w / 2},${A.y}h-14`; tx = A.x - A.w / 2 - 18; ty = A.y + 4; anchor = "end"; }
    else { const A = ID[src]!; stub = `M${A.x + A.w / 2},${A.y}h14`; tx = A.x + A.w / 2 + 18; ty = A.y + 4; anchor = "start"; }
    return { stub, x: tx, y: ty, anchor, go: to, text, ids };
  });
}

/** Tags that put a coloured marker dot on a box. */
export const MARK: Record<string, string> = {
  "Ring of Barahir": "barahir", "Ring of Thrór": "thror", "Bearer of Vilya": "vilya", "Bearer of Nenya": "nenya",
  "Bearer of Narya": "narya", "Bearer of the One Ring": "one", "One of the Nine": "nine",
  "Bore the Dragon-helm": "helm", "Maker of the Dragon-helm": "helm",
};
export const FATE: Record<string, string> = { a: "Alive after the War of the Ring", d: "Died during the War of the Ring" };

export interface Glyph {
  /** Soft coloured glow behind people; null for group labels. */
  blob: { x: number; y: number; w: number; h: number; r: number } | null;
  box: { x: number; y: number; w: number; h: number; r: number };
  /** Box text lines; person names are upper case. */
  texts: { x: number; y: number; text: string; sub: boolean }[];
  /** Fate star path data and kind. */
  fate: { d: string; kind: "a" | "d" } | null;
  marks: { cx: number; cy: number; r: number; mark: string }[];
  sils: { cx: number; cy: number; r: number; jewel: number; order: number }[];
}

export function glyph(n: TreeNode): Glyph {
  const blob = n.kind === "person" ? { x: n.x - n.w / 2 - 46, y: n.y - n.h / 2 - 34, w: n.w + 92, h: n.h + 68, r: 40 } : null;
  const box = { x: n.x - n.w / 2, y: n.y - n.h / 2, w: n.w, h: n.h, r: n.kind === "clan" ? 3 : 5 };
  const texts = n.kind === "clan"
    ? [{ x: n.x, y: n.y - 2, text: n.name, sub: false }, { x: n.x, y: n.y + 13, text: n.sub, sub: true }]
    : [{ x: n.x, y: n.y + 4, text: n.name.toUpperCase(), sub: false }];
  let fate: Glyph["fate"] = null;
  const marks: Glyph["marks"] = [], sils: Glyph["sils"] = [];
  if (n.kind === "person") {
    if (n.fate) {
      const cx = n.x - n.w / 2, cy = top(n), q = 7, s = 2;
      fate = { kind: n.fate, d: `M${cx},${cy - q}L${cx + s},${cy - s} ${cx + q},${cy} ${cx + s},${cy + s} ${cx},${cy + q} ${cx - s},${cy + s} ${cx - q},${cy} ${cx - s},${cy - s}Z` };
    }
    (n.tags ?? []).map((t) => MARK[t]).filter((m): m is string => !!m)
      .forEach((mark, i) => marks.push({ cx: n.x + n.w / 2 - 6 - 11 * i, cy: top(n), r: 4.5, mark }));
    (n.sil ?? []).forEach(([jewel, order], i) => sils.push({ cx: n.x + n.w / 2 - 7 - 15 * i, cy: bottom(n), r: 7, jewel, order }));
  }
  return { blob, box, texts, fate, marks, sils };
}

/** Bounding box of a set of nodes with the legacy padding (70 across, 60 down), in world units. */
export function bbox(list: { x: number; y: number; w: number; h: number }[]) {
  return {
    x0: Math.min(...list.map((n) => n.x - n.w / 2)) - 70,
    x1: Math.max(...list.map((n) => n.x + n.w / 2)) + 70,
    y0: Math.min(...list.map(top)) - 60,
    y1: Math.max(...list.map(bottom)) + 60,
  };
}
export type Box = ReturnType<typeof bbox>;

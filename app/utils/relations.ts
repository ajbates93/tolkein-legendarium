// "How are they related?": a port of the legacy climb / blood / anyPath / kinTerm / chainRows / showRelation.
// Returns data, not HTML. The model in the search box never computes relationships; this does.
import type { Tree } from "./tree";
import { top } from "./tree";

interface Climb { n: number; via: string | null; vague: boolean }

/** Every ancestor of id with its distance, the child it was reached through, and whether an unnamed gap was crossed. */
function climb(tree: Tree, id: string): Map<string, Climb> {
  const d = new Map<string, Climb>([[id, { n: 0, via: null, vague: false }]]);
  const q = [id];
  while (q.length) {
    const x = q.shift()!, dx = d.get(x)!;
    for (const p of tree.parents[x]!) if (!d.has(p)) { d.set(p, { n: dx.n + 1, via: x, vague: dx.vague }); q.push(p); }
    for (const p of tree.fore[x]!) if (!d.has(p)) { d.set(p, { n: dx.n + 1, via: x, vague: true }); q.push(p); }
  }
  return d;
}

export interface Blood {
  /** Nearest shared ancestor. */
  top: string;
  /** Total steps, steps up from a, steps down to b. */
  s: number;
  u: number;
  d: number;
  vague: boolean;
  /** a … top … b */
  path: string[];
}

export function blood(tree: Tree, a: string, b: string): Blood | null {
  const A = climb(tree, a), B = climb(tree, b);
  let best: Omit<Blood, "path"> | null = null;
  A.forEach((va, key) => {
    const vb = B.get(key);
    if (vb) {
      const s = va.n + vb.n;
      if (!best || s < best.s) best = { top: key, s, u: va.n, d: vb.n, vague: va.vague || vb.vague };
    }
  });
  if (!best) return null;
  const b0: Omit<Blood, "path"> = best;
  const down = (m: Map<string, Climb>) => {
    const out: string[] = [];
    let x: string | null = b0.top;
    while (x != null) { out.push(x); x = m.get(x)!.via; }
    return out;
  };
  return { ...b0, path: down(A).reverse().concat(down(B).slice(1)) };
}

/**
 * A second, separate blood tie: the closest shared ancestor that is not a forebear of another shared ancestor
 * and gives a different relationship from the first. Null when there is none, or when it crosses unnamed generations.
 */
export function secondBlood(tree: Tree, a: string, b: string, first: Blood): { top: string; u: number; d: number } | null {
  if (first.vague || first.u === 0 || first.d === 0) return null;
  const A = climb(tree, a), B = climb(tree, b);
  const shared = [...A.keys()].filter((id) => B.has(id));
  const above = new Set<string>();
  for (const id of shared) for (const up of climb(tree, id).keys()) if (up !== id) above.add(up);
  let best: { top: string; u: number; d: number } | null = null;
  for (const id of shared) {
    const va = A.get(id)!, vb = B.get(id)!;
    if (above.has(id) || va.vague || vb.vague || (va.n === first.u && vb.n === first.d)) continue;
    if (!best || va.n + vb.n < best.u + best.d) best = { top: id, u: va.n, d: vb.n };
  }
  return best;
}

/** Shortest route through any recorded tie: marriage, beloved, parent, child, forebear, heir. */
export function anyPath(tree: Tree, a: string, b: string): string[] | null {
  const prev = new Map<string, string | null>([[a, null]]);
  const q = [a];
  while (q.length) {
    const x = q.shift()!;
    if (x === b) break;
    const next = ([] as string[]).concat(tree.spouses[x]!, tree.betrothed[x]!, tree.parents[x]!, tree.kids[x]!, tree.fore[x]!, tree.heirs[x]!);
    for (const y of next) if (!prev.has(y)) { prev.set(y, x); q.push(y); }
  }
  if (!prev.has(b)) return null;
  const out: string[] = [];
  let x: string | null = b;
  while (x != null) { out.push(x); x = prev.get(x)!; }
  return out.reverse();
}

export const ORD = (n: number) => n + (n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th");
const greats = (n: number) => (n <= 0 ? "" : n <= 2 ? "great-".repeat(n) : n + "× great-");

const isHalf = (tree: Tree, a: string, b: string) => {
  const pa = tree.parents[a]!, pb = tree.parents[b]!;
  return pa.length > 1 && pb.length > 1 && pa.filter((p) => pb.includes(p)).length === 1;
};

/** What a is to b, given a is u steps below and b is d steps below their shared ancestor. */
export function kinTerm(tree: Tree, u: number, d: number, sex: string, a: string, b: string): string {
  const mf = (m: string, f: string, x: string) => (sex === "m" ? m : sex === "f" ? f : x);
  if (u === 0 && d === 0) return "the same person as";
  if (u === 0) return d === 1 ? mf("father", "mother", "parent") : greats(d - 2) + mf("grandfather", "grandmother", "grandparent");
  if (d === 0) return u === 1 ? mf("son", "daughter", "child") : greats(u - 2) + mf("grandson", "granddaughter", "grandchild");
  if (u === 1 && d === 1) return (isHalf(tree, a, b) ? "half-" : "") + mf("brother", "sister", "sibling");
  if (u === 1) return greats(d - 2) + mf("uncle", "aunt", "uncle or aunt");
  if (d === 1) return greats(u - 2) + mf("nephew", "niece", "nephew or niece");
  const deg = Math.min(u, d) - 1, rem = Math.abs(u - d);
  return ORD(deg) + " cousin" + (rem ? (rem === 1 ? " once" : rem === 2 ? " twice" : " " + rem + " times") + " removed" : "");
}

/** The tie from x to the next person y on a route. */
export function step(tree: Tree, x: string, y: string): string {
  return tree.parents[x]!.includes(y) ? "child of"
    : tree.kids[x]!.includes(y) ? "parent of"
    : tree.spouses[x]!.includes(y) ? "married to"
    : tree.betrothed[x]!.includes(y) ? "beloved of"
    : tree.fore[x]!.includes(y) ? "descendant of"
    : "forebear of";
}

/** step() with the gendered word the chain shows. */
export function stepG(tree: Tree, x: string, y: string): string {
  const sx = tree.byId[x]!.sex, mf = (m: string, f: string, n: string) => (sx === "m" ? m : sx === "f" ? f : n), t = step(tree, x, y);
  return t === "child of" ? mf("son", "daughter", "child") + " of"
    : t === "parent of" ? mf("father", "mother", "parent") + " of"
    : t === "married to" ? mf("husband", "wife", "spouse") + " of"
    : t;
}

export interface ChainRow { step: string; id: string }

/** The route as rows. Child-of then parent-of through a shared parent collapses to "brother of". */
export function chainRows(tree: Tree, path: string[]): ChainRow[] {
  const rows: ChainRow[] = [];
  for (let i = 0; i < path.length; i++) {
    const a = path[i - 1], t = path[i]!, b = path[i + 1];
    if (i > 0 && b && tree.parents[a!]!.includes(t) && tree.kids[t]!.includes(b)) {
      const sx = tree.byId[a!]!.sex;
      rows.push({ step: (isHalf(tree, a!, b) ? "half-" : "") + (sx === "m" ? "brother" : sx === "f" ? "sister" : "sibling") + " of", id: b });
      i++;
      continue;
    }
    rows.push({ step: i ? stepG(tree, a!, t) : "", id: t });
  }
  return rows;
}

/** A run of text with people in it; ids render as buttons with the person's name. */
export type Part = string | { id: string };

export interface Relation {
  a: string;
  b: string;
  kind: "spouse" | "blood" | "route" | "none";
  /** The bold headline. */
  headline: Part[];
  /** Further paragraphs, in order. */
  more: Part[][];
  chain: ChainRow[];
  /** Every person on the route, including a parent the chain collapses into "brother of". Empty when unrelated. */
  path: string[];
  /** People to highlight on the tree. */
  highlight: string[];
  /** Extra lines drawn over the tree: a sibling-bar route through an omitted parent. SVG path data. */
  overlays: { d: string; ids: [string, string] }[];
}

export function relate(tree: Tree, a: string, b: string): Relation {
  const A = tree.byId[a]!, B = tree.byId[b]!, bl = blood(tree, a, b), any = anyPath(tree, a, b);
  const P = tree.parents, K = tree.kids;
  const bloodLine = (bl: Blood): string => {
    if (bl.vague)
      return bl.u === 0 ? `${A.name} is a distant forebear of ${B.name}, through generations the records do not name.`
        : bl.d === 0 ? `${A.name} is a distant descendant of ${B.name}, through generations the records do not name.`
        : `They are distant kin: both descend from ${tree.byId[bl.top]!.name}, through generations the records do not all name.`;
    return `${A.name} is ${B.name}'s ${kinTerm(tree, bl.u, bl.d, A.sex, a, b)}.`;
  };

  let kind: Relation["kind"], headline: Part[], path: string[] | null = null;
  const more: Part[][] = [];
  if (any && any.length === 2 && !P[a]!.includes(b) && !K[a]!.includes(b) && !(bl && bl.s === 1)) {
    kind = "spouse";
    path = any;
    const s = step(tree, a, b);
    headline = [`${A.name} is ${s === "married to" ? (A.sex === "f" ? "the wife of" : "the husband of") : s} ${B.name}.`];
    if (bl) more.push([`They are also blood relatives. ${bloodLine(bl)}`]);
  } else if (bl && (!any || bl.u === 0 || bl.d === 0 || bl.path.length <= any.length + 2)) {
    kind = "blood";
    path = bl.path;
    headline = [bloodLine(bl)];
    if (bl.u > 0 && bl.d > 0) more.push(["Nearest shared ancestor: ", { id: bl.top }]);
    const second = secondBlood(tree, a, b, bl);
    if (second) more.push([`Also ${B.name}'s ${kinTerm(tree, second.u, second.d, A.sex, a, b)}, through `, { id: second.top }, "."]);
  } else if (any) {
    kind = "route";
    path = any;
    headline = [`They are connected through ${any.length - 1} steps, by marriage as well as blood.`];
    if (bl) more.push(["They also share an ancestor far back: ", { id: bl.top }, "."]);
  } else {
    kind = "none";
    headline = ["No family connection is recorded between them."];
    more.push(["They belong to separate trees on the chart."]);
  }

  const hl = new Set(path ?? [a, b]);
  const overlays: Relation["overlays"] = [];
  if (path)
    for (let i = 1; i < path.length - 1; i++) {
      const x = path[i - 1]!, t = path[i]!, y = path[i + 1]!;
      if (!(P[x]!.includes(t) && K[t]!.includes(y))) continue;
      // Siblings: route along their family's bar instead of up through the parent.
      const fam = tree.families.find((f) => f.p.length && f.c.includes(x) && f.c.includes(y));
      if (!fam) continue;
      hl.delete(t);
      const X = tree.byId[x]!, Y = tree.byId[y]!;
      overlays.push({ d: `M${X.x},${top(X)}V${fam.busY}H${Y.x}V${top(Y)}`, ids: [x, y] });
    }

  return { a, b, kind, headline, more, chain: path ? chainRows(tree, path) : [], path: path ?? [], highlight: [...hl], overlays };
}

/** Plain text of parts, with ids replaced by names. */
export const partsText = (tree: Tree, parts: Part[]) => parts.map((p) => (typeof p === "string" ? p : tree.byId[p.id]!.name)).join("");

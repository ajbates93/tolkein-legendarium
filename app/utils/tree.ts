// The tree model: the dataset plus everything the legacy page derived from it after loading
// (box sizes, parsed dates, relation maps, timeline spans). Pure; no DOM.
import type { Clan, Dataset, Family, Groups, Links, Node, Note, Person } from "../../shared/data";
import { dateInfo } from "./dates";
import { computeSpans } from "./timeline";

interface Derived {
  /** Box width and height in world units. */
  w: number;
  h: number;
  /** Absolute years (see dates.ts), or null when unknown. */
  born: number | null;
  died: number | null;
  /** Card date line, e.g. "Born T.A. 2931 · Died Fo.A. 120". */
  dates?: string;
  /** Timeline span; people only. t1 may be Infinity. */
  t0?: number;
  t1?: number;
}
export type TreePerson = Person & Derived;
export type TreeClan = Clan & Derived;
export type TreeNode = TreePerson | TreeClan;

/** A family with its bar position resolved (the legacy page's f._bus). */
export interface TreeFamily extends Family {
  busY: number;
}

export type RelMap = Record<string, string[]>;

export interface Tree {
  nodes: TreeNode[];
  byId: Record<string, TreeNode>;
  groups: Groups;
  links: Links;
  notes: Note[];
  families: TreeFamily[];
  parents: RelMap;
  kids: RelMap;
  spouses: RelMap;
  betrothed: RelMap;
  /** Forebears through unnamed generations (dotted descent and FAR). */
  fore: RelMap;
  heirs: RelMap;
}

export const top = (n: { y: number; h: number }) => n.y - n.h / 2;
export const bottom = (n: { y: number; h: number }) => n.y + n.h / 2;

function size(n: Node): { w: number; h: number } {
  if (n.kind === "clan") return { w: Math.max(n.name.length * 9.5, n.sub.length * 5.6) + 26, h: 44 };
  return { w: Math.max(64, n.name.length * 8.3 + 24), h: 30 };
}

export function buildTree(ds: Dataset): Tree {
  const nodes: TreeNode[] = ds.people.map((n) => {
    const d = dateInfo(n, ds.dates[n.id]);
    const out = { ...n, ...size(n), born: d.born, died: d.died } as TreeNode;
    if (d.text) out.dates = d.text;
    return out;
  });
  const byId: Record<string, TreeNode> = {};
  for (const n of nodes) byId[n.id] = n;

  const L = ds.links;
  const map = (): RelMap => Object.fromEntries(nodes.map((n) => [n.id, [] as string[]]));
  const parents = map(), kids = map(), spouses = map(), betrothed = map(), fore = map(), heirs = map();
  for (const f of L.families.concat(L.hiddenFamilies))
    for (const ch of f.c) for (const pa of f.p) {
      parents[ch]!.push(pa);
      kids[pa]!.push(ch);
    }
  for (const [a, b, t] of L.marriages.concat(L.hiddenMarriages)) {
    const m = t === "bet" ? betrothed : spouses;
    m[a]!.push(b);
    m[b]!.push(a);
  }
  for (const [a, b, t] of L.links) {
    // Links from a couple ("a+b") are drawn but are not forebear relations.
    if ((t === "origin" || t === "desc" || t === "descR") && byId[a]?.kind === "person" && byId[b]!.kind === "person") {
      fore[b]!.push(a);
      heirs[a]!.push(b);
    }
  }
  for (const [a, b] of L.far) {
    fore[b]!.push(a);
    heirs[a]!.push(b);
  }

  const families: TreeFamily[] = L.families.map((f) => ({
    ...f,
    busY: f.bus ?? Math.min(...f.c.map((i) => top(byId[i]!))) - 30,
  }));

  const tree: Tree = { nodes, byId, groups: ds.groups, links: L, notes: ds.notes, families, parents, kids, spouses, betrothed, fore, heirs };
  computeSpans(tree);
  return tree;
}

/**
 * Siblings through any family, drawn or hidden, in first-seen order. One couple's children can be split across
 * several families (to fit the chart, or because one is drawn elsewhere), so families with the same parents count as one.
 */
export function siblings(tree: Tree, id: string): string[] {
  const all = tree.links.families.concat(tree.links.hiddenFamilies);
  const key = (f: Family) => [...f.p].sort().join("+");
  const s = new Set<string>();
  for (const own of all) {
    if (!own.c.includes(id)) continue;
    for (const f of all)
      if (f === own || (own.p.length && key(f) === key(own))) for (const x of f.c) if (x !== id) s.add(x);
  }
  return [...s];
}

/** The bloodline shown when a person is selected: all ancestors, all descendants, spouses and beloved. */
export function lineage(tree: Tree, id: string): Set<string> {
  const set = new Set([id]);
  const up = (i: string) => {
    for (const p of tree.parents[i]!.concat(tree.fore[i]!)) if (!set.has(p)) { set.add(p); up(p); }
  };
  const down = (i: string) => {
    for (const c of tree.kids[i]!.concat(tree.heirs[i]!)) if (!set.has(c)) { set.add(c); down(c); }
  };
  up(id);
  down(id);
  for (const s of tree.spouses[id]!) set.add(s);
  for (const s of tree.betrothed[id]!) set.add(s);
  return set;
}

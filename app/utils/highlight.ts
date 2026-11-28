// Which boxes, lines and pointer labels light up, and which fade with the timeline. Ported from paint() and paintTime().
import type { Tree } from "./tree";
import type { Edge, JumpLabel } from "./geometry";
import { isGone } from "./timeline";

export interface Lit {
  nodes: Set<string>;
  /** Indices into the edge list. */
  edges: Set<number>;
  /** Short lines from a highlighted parent to the midpoint of the couple, when only one parent is lit. */
  stubs: string[];
  /** Indices into the jump list. */
  jumps: Set<number>;
}

export function edgeLit(e: Edge, set: Set<string>): boolean {
  if (e.fam) return set.has(e.fam[1]) && e.fam[0].some((p) => set.has(p));
  if (e.ids) return e.ids.every((i) => set.has(i));
  return false;
}

export function lit(tree: Tree, edges: Edge[], jumps: JumpLabel[], set: Set<string>): Lit {
  const on = new Set<number>();
  edges.forEach((e, i) => edgeLit(e, set) && on.add(i));
  const stubs: string[] = [], seen = new Set<string>();
  for (const i of on) {
    const fam = edges[i]!.fam;
    if (!fam || fam[0].length !== 2) continue;
    const ins = fam[0].filter((p) => set.has(p));
    const key = fam[0].join();
    if (ins.length !== 1 || seen.has(key)) continue;
    seen.add(key);
    const P = tree.byId[ins[0]!]!, Q = tree.byId[fam[0].find((p) => p !== ins[0])!]!, mid = (P.x + Q.x) / 2;
    stubs.push(`M${P.x + (Q.x > P.x ? 1 : -1) * P.w / 2},${P.y}H${mid}`);
  }
  const j = new Set<number>();
  jumps.forEach((t, i) => t.ids.every((x) => set.has(x)) && j.add(i));
  return { nodes: new Set(tree.nodes.filter((n) => set.has(n.id)).map((n) => n.id)), edges: on, stubs, jumps: j };
}

/** The people of one group, as the people buttons highlight them (group labels included). */
export const groupSet = (tree: Tree, g: string) => new Set(tree.nodes.filter((n) => n.g === g).map((n) => n.id));

export interface Gone { nodes: Set<string>; edges: Set<number> }

/** Who and which lines are hidden at absolute year t. */
export function goneAt(tree: Tree, edges: Edge[], t: number): Gone {
  const nodes = new Set(tree.nodes.filter((n) => isGone(n, t)).map((n) => n.id));
  const out = new Set<number>();
  edges.forEach((e, i) => {
    const g = e.fam ? nodes.has(e.fam[1]) : e.ids ? e.ids.some((x) => nodes.has(x)) : false;
    if (g) out.add(i);
  });
  return { nodes, edges: out };
}

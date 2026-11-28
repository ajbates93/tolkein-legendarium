// Timeline spans. People without dates get an estimated span from their relatives, then per-people defaults.
import type { Tree } from "./tree";
import { ABS } from "./dates";

/** Typical generation length per people, in years. */
export const GEN: Record<string, number> = { beor: 28, hador: 28, haladin: 28, easterling: 28, numenor: 90, arnor: 75, gondor: 65, rohan: 28, hobbit: 35, dwarf: 100, halfelven: 40 };
/** Typical lifespan per people. Peoples not listed are treated as undying. */
export const LIFE: Record<string, number> = { beor: 70, hador: 70, haladin: 70, easterling: 70, numenor: 300, arnor: 150, gondor: 100, rohan: 72, hobbit: 95, dwarf: 250 };
/** Fallback start year per people, when nothing nearby has a date. */
export const DEF: Record<string, number> = {
  valar: -1e6, maia: -1e6, evil: -1e6, wild: -1e6,
  noldor: -640, vanyar: -700, teleri: -700, sindar: -640, nandor: -600, avari: -900,
  halfelven: 500, beor: 420, hador: 420, haladin: 420, easterling: 430,
  numenor: 590 + 1500, arnor: 4031 + 1500, gondor: 4031 + 1500, rohan: 4031 + 2700, hobbit: 4031 + 2900, dwarf: 4031 + 2700,
};

export const TMIN = -900;
export const TMAX = 7052 + 130;
/** Where the slider starts. */
export const TSTART = ABS("T3019");

/** The first Elves, who awoke at Cuiviénen: placed at the start of the timeline. */
const FIRST_ELVES = ["tata", "tatie", "imin", "iminye", "enel", "enelye"];

/** Fills t0 and t1 on every person, in place. Mirrors the legacy spans() block, including its pass order. */
export function computeSpans(tree: Tree): void {
  for (const id of FIRST_ELVES) tree.byId[id]!.born = -900;
  const P = tree.nodes.filter((n) => n.kind === "person");
  const t0 = (i: string) => tree.byId[i]!.t0;
  const known = (v: number | undefined): v is number => v != null && v > -1e5;
  for (const n of P) n.t0 = n.born ?? undefined;
  for (let pass = 0; pass < 40; pass++) {
    let changed = false;
    for (const n of P) {
      if (n.t0 != null) continue;
      const g = GEN[n.g] || 60;
      const kb = tree.kids[n.id]!.concat(tree.heirs[n.id]!).map(t0).filter(known);
      const pb = tree.parents[n.id]!.map(t0).filter(known);
      const sb = tree.spouses[n.id]!.map(t0).filter(known);
      let v: number | null = null;
      if (pb.length) v = Math.max(...pb) + g;
      else if (kb.length) v = Math.min(...kb) - g;
      else if (sb.length) v = sb[0]!;
      if (v != null) {
        n.t0 = v;
        changed = true;
      }
    }
    if (!changed) break;
  }
  for (const n of P) {
    if (n.t0 == null) n.t0 = DEF[n.g]!;
    const back = (n.kind === "person" && n.tags ? n.tags : []).some((t) => t === "Re-embodied");
    const life = LIFE[n.g];
    const fate = n.kind === "person" ? n.fate : undefined;
    if (n.died != null && !back) n.t1 = n.died;
    else if (life && fate !== "a") n.t1 = n.t0 + life;
    else if (life && fate === "a") n.t1 = Math.max(7052 + 30, n.t0 + life);
    else n.t1 = Infinity;
    if (n.t1 < n.t0) n.t1 = n.t0 + 1;
  }
}

/** True when a person is hidden at absolute year t. Group labels are never hidden. */
export function isGone(n: { kind: string; t0?: number; t1?: number }, t: number): boolean {
  return n.kind === "person" && (n.t0! > t || n.t1! < t);
}

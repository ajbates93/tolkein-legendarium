// What a person's card shows, ported from the legacy fill(). Pure; the component renders it.
import type { Tree, TreeNode } from "./tree";
import { siblings } from "./tree";
import { FATE } from "./geometry";
import { ORD } from "./relations";

/** Which Silmarils someone held (0-2, one colour each) and a sentence saying so. */
export interface SilmarilBadge { jewels: number[]; text: string }

export interface CardInfo {
  name: string;
  aka: string | null;
  /** The people's name first, then the group sub-label and tags. */
  meta: string[];
  /** Shown after the tags, with a coloured dot per jewel. */
  silmaril: SilmarilBadge | null;
  /** Alive after, or died during, the War of the Ring. Shown last. */
  fate: string | null;
  title: string | null;
  dates: string | null;
  bio: string;
  relatives: { label: string; ids: string[] }[];
}

export function cardInfo(tree: Tree, n: TreeNode): CardInfo {
  const meta = [tree.groups.groups[n.g]![0]];
  let aka: string | null = null, title: string | null = null, silmaril: SilmarilBadge | null = null, fate: string | null = null;
  const relatives: CardInfo["relatives"] = [];
  if (n.kind === "clan") meta.push(n.sub);
  else {
    aka = n.aka ?? null;
    title = n.title ?? null;
    meta.push(...(n.tags ?? []));
    if (n.sil) silmaril = silmarilBadge(n.sil);
    if (n.fate) fate = FATE[n.fate]!;
    const add = (label: string, ids: string[]) => ids.length && relatives.push({ label, ids });
    add("Parents", tree.parents[n.id]!);
    add("Forebear", tree.fore[n.id]!);
    add("Spouse", tree.spouses[n.id]!);
    add("Beloved", tree.betrothed[n.id]!);
    add("Siblings", siblings(tree, n.id));
    add("Children", tree.kids[n.id]!);
    add("Later heirs", tree.heirs[n.id]!);
  }
  return { name: n.name, aka, meta, silmaril, fate, title, dates: n.dates ?? null, bio: n.bio, relatives };
}

const joinAnd = (xs: string[]) => (xs.length < 2 ? xs.join("") : xs.slice(0, -1).join(", ") + " and " + xs[xs.length - 1]);

/**
 * "Held all three Silmarils (2nd holder of each)", "Held a Silmaril twice (3rd and 6th holder)".
 * Holdings are [jewel, order]: order 1 is Fëanor, who made them.
 */
export function silmarilBadge(sil: [number, number][]): SilmarilBadge {
  const jewels = [...new Set(sil.map(([j]) => j))].sort((a, b) => a - b);
  const orders = [...new Set(sil.map(([, o]) => o))].sort((a, b) => a - b).map(ORD);
  const count = jewels.length === 3 ? "all three Silmarils" : jewels.length === 2 ? "two Silmarils" : "a Silmaril";
  const times = jewels.length === 1 && sil.length > 1 ? (sil.length === 2 ? " twice" : ` ${sil.length} times`) : "";
  const each = jewels.length > 1 && orders.length === 1 ? " of each" : "";
  return { jewels, text: `Held ${count}${times} (${joinAnd(orders)} holder${each})` };
}

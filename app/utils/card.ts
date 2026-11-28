// What a person's card shows, ported from the legacy fill(). Pure; the component renders it.
import type { Tree, TreeNode } from "./tree";
import { siblings } from "./tree";
import { FATE } from "./geometry";
import { ORD } from "./relations";

export interface CardInfo {
  name: string;
  aka: string | null;
  /** The people's name first, then the group sub-label, tags, Silmaril and fate badges. */
  meta: string[];
  title: string | null;
  dates: string | null;
  bio: string;
  relatives: { label: string; ids: string[] }[];
}

export function cardInfo(tree: Tree, n: TreeNode): CardInfo {
  const meta = [tree.groups.groups[n.g]![0]];
  let aka: string | null = null, title: string | null = null;
  const relatives: CardInfo["relatives"] = [];
  if (n.kind === "clan") meta.push(n.sub);
  else {
    aka = n.aka ?? null;
    title = n.title ?? null;
    meta.push(...(n.tags ?? []));
    if (n.sil) meta.push(`Silmaril: ${[...new Set(n.sil.map((x) => ORD(x[1])))].join(" and ")} to hold it`);
    if (n.fate) meta.push(FATE[n.fate]!);
    const add = (label: string, ids: string[]) => ids.length && relatives.push({ label, ids });
    add("Parents", tree.parents[n.id]!);
    add("Forebear", tree.fore[n.id]!);
    add("Spouse", tree.spouses[n.id]!);
    add("Beloved", tree.betrothed[n.id]!);
    add("Siblings", siblings(tree, n.id));
    add("Children", tree.kids[n.id]!);
    add("Later heirs", tree.heirs[n.id]!);
  }
  return { name: n.name, aka, meta, title, dates: n.dates ?? null, bio: n.bio, relatives };
}

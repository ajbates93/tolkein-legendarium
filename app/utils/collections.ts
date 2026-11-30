// Collections: named groups that cut across the peoples, such as the Istari or the Fellowship.
// A person keeps their people and colour; a collection only says who else belongs with them.
import type { Collection } from "../../shared/data";
import { norm } from "./search";

/** Collections whose name or alternative names match what was typed. Accent-insensitive, as the name search. */
export function searchCollections(all: Collection[], query: string, limit = 3): Collection[] {
  const v = norm(query.trim());
  if (v.length < 2) return [];
  const hay = (c: Collection) => norm(c.name + ", " + (c.aka ?? ""));
  return all
    .filter((c) => hay(c).includes(v))
    .sort((a, b) => hay(a).indexOf(v) - hay(b).indexOf(v))
    .slice(0, limit);
}

/** The collections a person belongs to, in the file's order. */
export const collectionsOf = (all: Collection[], id: string): Collection[] => all.filter((c) => c.members.includes(id));

// The legacy page's data, rebuilt from the golden record (tests/golden/data.json).
// The port tests run against this frozen copy, not data/*.json, so they keep checking the code against the
// original page while the live data is corrected and extended.
import golden from "./golden/data.json";
import type { Dataset, Node } from "../shared/data";

const AUTHORED = ["id", "kind", "name", "sub", "g", "sex", "x", "y", "title", "bio", "aka", "tags", "king", "sil", "fate"];
const pick = (o: Record<string, unknown>) => Object.fromEntries(AUTHORED.filter((k) => k in o).map((k) => [k, o[k]]));
const noUnderscore = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([k]) => !k.startsWith("_")));
const T = golden.tables as Record<string, any>;

export const legacyDataset = {
  people: golden.nodes.map((n) => pick(n as never)) as unknown as Node[],
  groups: { groups: T.GROUPS, order: T.GORDER },
  links: {
    marriages: T.M,
    hiddenMarriages: T.HIDM,
    families: T.F.map(noUnderscore),
    hiddenFamilies: T.HID.map(noUnderscore),
    links: T.K,
    far: T.FAR,
    jumps: T.J,
  },
  dates: T.DT,
  notes: T.NOTES,
  // Collections did not exist on the legacy page.
  collections: [],
} as Dataset;

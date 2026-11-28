// Phase 2: the extracted JSON must reproduce the legacy page's data exactly (tests/golden/data.json).
import { describe, expect, it } from "vitest";
import golden from "./golden/data.json";
import { dataset } from "../shared/dataset";
import { validateDataset } from "../shared/data";

const AUTHORED = ["id", "kind", "name", "sub", "g", "sex", "x", "y", "title", "bio", "aka", "tags", "king", "sil", "fate"];
const pick = (o: Record<string, unknown>) => Object.fromEntries(AUTHORED.filter((k) => k in o).map((k) => [k, o[k]]));
const noUnderscore = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([k]) => !k.startsWith("_")));
const T = golden.tables as Record<string, any>;

describe("data/*.json", () => {
  it("passes validation", () => {
    expect(validateDataset(dataset)).toEqual([]);
  });

  it("has every node, in order, with identical authored fields", () => {
    expect(dataset.people.map((n) => pick(n as never))).toEqual(golden.nodes.map((n) => pick(n as never)));
  });

  it("has identical groups, links, dates and notes", () => {
    expect(dataset.groups).toEqual({ groups: T.GROUPS, order: T.GORDER });
    expect(dataset.links.marriages).toEqual(T.M);
    expect(dataset.links.hiddenMarriages).toEqual(T.HIDM);
    expect(dataset.links.families).toEqual(T.F.map(noUnderscore));
    expect(dataset.links.hiddenFamilies).toEqual(T.HID.map(noUnderscore));
    expect(dataset.links.links).toEqual(T.K);
    expect(dataset.links.far).toEqual(T.FAR);
    expect(dataset.links.jumps).toEqual(T.J);
    expect(dataset.dates).toEqual(T.DT);
    expect(dataset.notes).toEqual(T.NOTES);
  });
});

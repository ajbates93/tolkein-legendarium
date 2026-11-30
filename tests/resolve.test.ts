// Name resolution, tested against the frozen legacy data so corrections to data/*.json do not change the answers.
import { describe, expect, it } from "vitest";
import { legacyDataset as dataset } from "./legacy-dataset";
import { dataset as live } from "../shared/dataset";
import { buildTree } from "../app/utils/tree";
import { searchCollections, collectionsOf } from "../app/utils/collections";
import { validateDataset } from "../shared/data";
import { editDistance, isQuestionShaped, resolveName, suggestNames } from "../app/utils/resolve";

const tree = buildTree(dataset);
const r = (s: string | null) => resolveName(tree.nodes, s);

describe("resolveName", () => {
  it("takes a unique full name, ignoring accents and case", () => {
    expect(r("Luthien")).toEqual({ kind: "one", id: "luthien" });
    expect(r("ÉOWYN")).toEqual({ kind: "one", id: "eowyn" });
    expect(r("Tata")).toEqual({ kind: "one", id: "tata" });
    expect(r("Ecthelion")).toEqual({ kind: "one", id: "ecthelion" });
    expect(r("Ecthelion II")).toEqual({ kind: "one", id: "ecthelion2" });
    expect(r("Aragorn")).toEqual({ kind: "one", id: "aragorn" });
  });
  it("matches alternative names and their words", () => {
    expect(r("Morgoth")).toEqual({ kind: "one", id: "melkor" });
    expect(r("Thingol")).toEqual({ kind: "one", id: "elwe" });
    expect(r("Gil-galad")).toEqual({ kind: "one", id: "gilgalad" });
    expect(r("Curufinwë")).toEqual({ kind: "one", id: "feanor" });
  });
  it("offers a choice when several people share the name", () => {
    const b = r("Boromir");
    expect(b.kind).toBe("many");
    expect(b.kind === "many" && [...b.ids].sort()).toEqual(["boromir", "boromir_b", "boromir_s"]);
    expect(r("Morwen").kind).toBe("many");
    expect(r("Faramir").kind).toBe("many");
    expect(r("Gloin").kind).toBe("many");
  });
  it("forgives small misspellings", () => {
    expect(r("Galadrial")).toEqual({ kind: "one", id: "galadriel" });
    expect(r("Feanor")).toEqual({ kind: "one", id: "feanor" });
    expect(r("Isildor")).toEqual({ kind: "one", id: "isildur" });
  });
  it("falls back to the first word that names someone", () => {
    expect(r("Gandalf the Grey")).toEqual({ kind: "one", id: "gandalf" });
    expect(r("Aragorn son of Arathorn")).toEqual({ kind: "one", id: "aragorn" });
    expect(r("Frodo Baggins")).toEqual({ kind: "one", id: "frodo" });
    expect(r("Strider")).toEqual({ kind: "one", id: "aragorn" });
  });
  it("finds nobody for nonsense or empty input", () => {
    expect(r("Harry Potter")).toEqual({ kind: "none" });
    expect(r("")).toEqual({ kind: "none" });
    expect(r(null)).toEqual({ kind: "none" });
  });
  it("edit distance", () => {
    expect(editDistance("kitten", "sitting")).toBe(3);
    expect(editDistance("abc", "abc")).toBe(0);
    expect(editDistance("abcdef", "x", 2)).toBe(3);
  });
});

describe("type-ahead suggestions", () => {
  const first = (q: string) => suggestNames(tree.nodes, q)[0]?.id;
  it("suggests the right person for names written with epithets", () => {
    expect(first("gandalf the grey")).toBe("gandalf");
    expect(first("aragorn son of arathorn")).toBe("aragorn");
    expect(first("thorin oakenshield")).toBe("thorin2");
  });
  it("treats those as names, and relationship questions as questions", () => {
    for (const q of ["gandalf the grey", "aragorn son of arathorn", "thorin oakenshield"]) expect(isQuestionShaped(q)).toBe(false);
    expect(isQuestionShaped("how is aragorn related to elros")).toBe(true);
    // A question gets no name suggestions from the fallback, so Enter sends it to the model.
    expect(suggestNames(tree.nodes, "how is aragorn related to elros")).toEqual([]);
  });
  it("keeps the legacy substring results when there are any", () => {
    expect(first("galadr")).toBe("galadriel");
  });
});

// Collections are new data, not part of the legacy page, so these tests use the live data in data/*.json.
describe("collections", () => {
  const dataset = live;
  const all = dataset.collections;
  const ids = (q: string) => searchCollections(all, q).map((c) => c.id);
  it("has valid data: every member is a person on the tree", () => {
    expect(validateDataset(dataset)).toEqual([]);
    const people = new Set(dataset.people.filter((n) => n.kind === "person").map((n) => n.id));
    for (const c of all) for (const m of c.members) expect(people.has(m), `${c.id}: ${m}`).toBe(true);
  });
  it("finds a collection by name, alternative name and without accents", () => {
    expect(ids("istari")).toEqual(["istari"]);
    expect(ids("wizards")).toEqual(["istari"]);
    expect(ids("nazgul")).toEqual(["nazgul"]);
    expect(ids("ringwraiths")).toEqual(["nazgul"]);
    expect(ids("fellowship")).toEqual(["fellowship"]);
    expect(ids("sons of feanor")).toEqual(["sons-of-feanor"]);
  });
  it("ignores one letter and unrelated text", () => {
    expect(ids("i")).toEqual([]);
    expect(ids("aragorn")).toEqual([]);
  });
  it("lists the collections a person belongs to", () => {
    expect(collectionsOf(all, "gandalf").map((c) => c.id)).toEqual(["istari", "fellowship"]);
    expect(collectionsOf(all, "bilbo").map((c) => c.id)).toEqual(["thorins-company", "ring-bearers"]);
    expect(collectionsOf(all, "finwe")).toEqual([]);
  });
});

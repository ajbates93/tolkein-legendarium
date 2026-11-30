// data/*.json is the source of truth and is corrected over time, so it is not compared with the legacy record.
// These tests check that it is valid and that the tree still builds from it. The port itself is tested against
// the frozen legacy copy in tests/legacy-dataset.ts.
import { describe, expect, it } from "vitest";
import { dataset } from "../shared/dataset";
import { validateDataset } from "../shared/data";
import { legacyDataset } from "./legacy-dataset";
import { buildTree, siblings } from "../app/utils/tree";
import { buildEdges, buildJumps } from "../app/utils/geometry";
import { partsText, relate } from "../app/utils/relations";

describe("data/*.json", () => {
  it("passes validation", () => {
    expect(validateDataset(dataset)).toEqual([]);
  });

  it("keeps every id from the original chart, so shared links keep working", () => {
    const ids = new Set(dataset.people.map((n) => n.id));
    expect(legacyDataset.people.map((n) => n.id).filter((id) => !ids.has(id))).toEqual([]);
  });

  it("gives every node a name and a biography", () => {
    expect(dataset.people.filter((n) => !n.name.trim() || !n.bio.trim()).map((n) => n.id)).toEqual([]);
  });

  it("builds the tree, its lines and a relationship", () => {
    const tree = buildTree(dataset);
    expect(tree.nodes.length).toBe(dataset.people.length);
    expect(buildEdges(tree).length).toBeGreaterThan(0);
    expect(buildJumps(tree).length).toBeGreaterThan(0);
    expect(relate(tree, "aragorn", "arwen").chain.length).toBeGreaterThan(0);
  });
});

describe("hobbit families (The Lord of the Rings, Appendix C)", () => {
  const tree = buildTree(dataset);
  const said = (a: string, b: string) => {
    const r = relate(tree, a, b);
    return [r.headline, ...r.more].map((p) => partsText(tree, p)).join(" ");
  };

  it("gives both ties between Frodo and Bilbo, whichever is asked about first", () => {
    for (const [a, b, name] of [["frodo", "bilbo", "Bilbo"], ["bilbo", "frodo", "Frodo"]] as const) {
      expect(said(a, b)).toContain(`${name}'s 1st cousin once removed`);
      expect(said(a, b)).toContain(`Also ${name}'s 2nd cousin once removed, through Balbo.`);
    }
  });

  it.each([
    ["meriadoc", "peregrin", "Meriadoc is Peregrin's 1st cousin."],
    ["frodo", "meriadoc", "Frodo is Meriadoc's 1st cousin once removed."],
    ["frodo", "peregrin", "Frodo is Peregrin's 2nd cousin once removed."],
    ["bilbo", "meriadoc", "Bilbo is Meriadoc's 1st cousin twice removed."],
    ["bilbo", "peregrin", "Bilbo is Peregrin's 1st cousin twice removed."],
    ["otho", "bilbo", "Otho is Bilbo's 1st cousin."],
    ["bilbo", "gerontius", "Bilbo is Gerontius Took's grandson."],
    ["samwise", "rosie", "Samwise is the husband of Rosie."],
    ["meriadoc", "estella", "Meriadoc is Estella's 3rd cousin."],
  ])("%s and %s", (a, b, want) => expect(said(a, b)).toContain(want));

  it("no longer calls close hobbit relatives distant kin", () => {
    const five = ["bilbo", "frodo", "meriadoc", "peregrin", "gerontius"];
    for (const a of five) for (const b of five) if (a !== b) expect(said(a, b)).not.toContain("distant");
  });

  it("gives the Old Took twelve children, who all count as siblings", () => {
    expect(tree.kids.gerontius).toHaveLength(12);
    for (const id of tree.kids.gerontius!) expect(siblings(tree, id)).toHaveLength(11);
    expect(siblings(tree, "primula")).toEqual(["rorimac"]);
  });

  it("gives Rosie as a parent of Sam's children", () => {
    for (const id of ["elanor", "goldilocks"]) expect(tree.parents[id]).toEqual(["samwise", "rosie"]);
  });
});

describe("legacy record", () => {
  it("passes validation", () => {
    expect(validateDataset(legacyDataset)).toEqual([]);
  });
});

// data/*.json is the source of truth and is corrected over time, so it is not compared with the legacy record.
// These tests check that it is valid and that the tree still builds from it. The port itself is tested against
// the frozen legacy copy in tests/legacy-dataset.ts.
import { describe, expect, it } from "vitest";
import { dataset } from "../shared/dataset";
import { validateDataset } from "../shared/data";
import { legacyDataset } from "./legacy-dataset";
import { buildTree } from "../app/utils/tree";
import { buildEdges, buildJumps } from "../app/utils/geometry";
import { relate } from "../app/utils/relations";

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

describe("legacy record", () => {
  it("passes validation", () => {
    expect(validateDataset(legacyDataset)).toEqual([]);
  });
});

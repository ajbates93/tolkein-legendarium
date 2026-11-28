import { describe, expect, it } from "vitest";
import { dataset } from "../shared/dataset";
import { buildTree } from "../app/utils/tree";
import { editDistance, resolveName } from "../app/utils/resolve";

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

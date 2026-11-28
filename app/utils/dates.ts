// Dates as the legacy page reads them. A date is an era letter and a year: Y Years of the Trees,
// F/S/T/Q First to Fourth Age. "~" marks an estimate, used by the timeline and never shown on cards.
import type { Node } from "../../shared/data";

export const ERA: Record<string, [string, string]> = {
  Y: ["Y.T.", "Years of the Trees"],
  F: ["F.A.", "First Age"],
  S: ["S.A.", "Second Age"],
  T: ["T.A.", "Third Age"],
  Q: ["Fo.A.", "Fourth Age"],
};

/** Absolute year on one scale: Years of the Trees count double and end at 0; First Age 1 is 1. */
export function ABS(t: string): number {
  const y = +t.slice(1);
  return t[0] === "Y" ? (y - 1500) * 2 : t[0] === "F" ? y : t[0] === "S" ? 590 + y : t[0] === "T" ? 4031 + y : 7052 + y;
}

/** "T3019" -> "T.A. 3019" */
export const yr = (t: string) => ERA[t[0]!]![0] + " " + t.slice(1);

/** Label for an absolute year, as the timeline shows it. */
export function absLabel(a: number): string {
  a = Math.round(a);
  if (a < 1) return "Years of the Trees " + Math.round(1500 + a / 2);
  if (a <= 590) return "First Age " + a;
  if (a <= 4031) return "Second Age " + (a - 590);
  if (a <= 7052) return "Third Age " + (a - 4031);
  return "Fourth Age " + (a - 7052);
}

// People whose estimated death is still shown on the card, as "c. …".
const SHOW_ESTIMATED_DEATH = ["andreth", "morwen", "hurin"];

/** Parse one "born died [reign]" entry into absolute years and the card's date line. */
export function dateInfo(n: Node, s: string | undefined): { born: number | null; died: number | null; text?: string } {
  if (!s) return { born: null, died: null };
  const [b, d, r] = s.split(" ");
  const txt: string[] = [];
  let born: number | null = null, died: number | null = null;
  if (b && b !== "-") {
    born = ABS(b.replace("~", ""));
    if (b[0] !== "~") txt.push("Born " + yr(b));
  }
  if (d && d !== "-") {
    died = ABS(d.replace("~", ""));
    if (d[0] !== "~" || SHOW_ESTIMATED_DEATH.includes(n.id))
      txt.push(
        (n.g === "wild" && n.sex === "" ? "Destroyed " : ["melkor", "sauron"].includes(n.id) ? "Overthrown " : "Died ") +
          (d[0] === "~" ? "c. " : "") +
          yr(d.replace("~", "")),
      );
  }
  if (r) {
    const [a, z] = r.split("-") as [string, string | undefined];
    const steward = n.g === "gondor" && n.kind === "person" && /Steward/.test(n.title ?? "");
    txt.push((steward ? "Ruled " : "Reigned ") + yr(a) + (z ? (z[0] === a[0] ? "–" + z.slice(1) : " – " + yr(z)) : " onward"));
  }
  return txt.length ? { born, died, text: txt.join(" · ") } : { born, died };
}

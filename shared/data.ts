// Types for the files in data/, and a hand-written check that the JSON matches them.
// The data was extracted from the legacy page by scripts/extract-data.mjs; ids, coordinates and text are
// hand-tuned and must not be changed by code.

export type GroupId = string;
export type Sex = "m" | "f" | "";

export interface Person {
  id: string;
  kind: "person";
  name: string;
  g: GroupId;
  sex: Sex;
  x: number;
  y: number;
  title?: string;
  bio: string;
  aka?: string;
  tags?: string[];
  /** Ruler: drawn with a heavier border and fill. The legacy data mixes 1/0 and true/false. */
  king?: number | boolean;
  /** Silmaril holdings: [jewel 0-2, order in which this person held it]. */
  sil?: [number, number][];
  /** "a" alive after the War of the Ring, "d" died during it. */
  fate?: "a" | "d";
}

export interface Clan {
  id: string;
  kind: "clan";
  name: string;
  sub: string;
  g: GroupId;
  sex: "";
  x: number;
  y: number;
  bio: string;
}

export type Node = Person | Clan;

export interface Groups {
  /** id -> [label, description] */
  groups: Record<GroupId, [string, string]>;
  order: GroupId[];
}

/** [a, b] married; "bet" beloved or betrothed (dashed); "under" line drawn beneath (Túrin and Nienor). */
export type Marriage = [string, string] | [string, string, "bet" | "under"];

export interface Family {
  /** Parents. Empty means siblings with no named parent. */
  p: string[];
  c: string[];
  /** y of the horizontal bar. */
  bus?: number;
  /** Waypoint [x, y] the line passes through. */
  via?: [number, number];
  solid?: number;
}

export type LinkType = "origin" | "desc" | "descR" | "kin" | "tutor" | "create";
/** [from, to, type]. `from` may be a couple written "a+b". */
export type Link = [string, string, LinkType];

/** Descent through unnamed generations with no drawn line: [forebear, heir]. */
export type Far = [string, string];

/** "from … / to …" pointer: [anchor id or "a+b" couple, direction, target id, label]. */
export type Jump = [string, "up" | "down" | "left" | "right", string, string];

export interface Links {
  marriages: Marriage[];
  families: Family[];
  /** Parentage that is real but not drawn, because the people sit far apart. */
  hiddenFamilies: Family[];
  hiddenMarriages: Marriage[];
  links: Link[];
  far: Far[];
  jumps: Jump[];
}

/** id -> "born died [reign]" with era prefixes Y/F/S/T/Q; "~" marks an estimate; "-" unknown. */
export type Dates = Record<string, string>;

/** [x, y, text, style] free-floating caption. */
export type Note = [number, number, string, string];

/** A named group that cuts across the peoples: the Istari, the Fellowship. */
export interface Collection {
  id: string;
  name: string;
  /** Comma-separated alternative names, matched by search. */
  aka?: string;
  description: string;
  /** Person ids. */
  members: string[];
}

export interface Dataset {
  collections: Collection[];
  people: Node[];
  groups: Groups;
  links: Links;
  dates: Dates;
  notes: Note[];
}

// ---------- validation ----------

const isStr = (v: unknown): v is string => typeof v === "string";
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isStrArr = (v: unknown): v is string[] => Array.isArray(v) && v.every(isStr);
const DATE_PART = /^(-|~?[YFSTQ]-?\d+)$/;

/** Returns a list of problems; empty means the data is valid. */
export function validateDataset(d: Dataset): string[] {
  const errs: string[] = [];
  const err = (m: string) => errs.push(m);
  const ids = new Set<string>();

  if (!Array.isArray(d.people)) return ["people.json is not an array"];
  for (const n of d.people) {
    const where = `node ${(n as { id?: unknown }).id}`;
    if (!isStr(n.id) || !n.id) err(`${where}: missing id`);
    if (ids.has(n.id)) err(`${where}: duplicate id`);
    ids.add(n.id);
    if (n.kind !== "person" && n.kind !== "clan") err(`${where}: bad kind`);
    if (!isStr(n.name) || !isStr(n.bio) || !isStr(n.g)) err(`${where}: name, bio and g must be strings`);
    if (!isNum(n.x) || !isNum(n.y)) err(`${where}: x and y must be numbers`);
    if (!["m", "f", ""].includes(n.sex)) err(`${where}: bad sex`);
    if (!d.groups?.groups?.[n.g]) err(`${where}: unknown group ${n.g}`);
    if (n.kind === "clan") {
      if (!isStr(n.sub)) err(`${where}: clan needs sub`);
    } else {
      if (n.title !== undefined && !isStr(n.title)) err(`${where}: bad title`);
      if (n.aka !== undefined && !isStr(n.aka)) err(`${where}: bad aka`);
      if (n.tags !== undefined && !isStrArr(n.tags)) err(`${where}: bad tags`);
      if (n.king !== undefined && !isNum(n.king) && typeof n.king !== "boolean") err(`${where}: bad king`);
      if (n.fate !== undefined && n.fate !== "a" && n.fate !== "d") err(`${where}: bad fate`);
      if (n.sil !== undefined && !(Array.isArray(n.sil) && n.sil.every((s) => Array.isArray(s) && s.length === 2 && s.every(isNum))))
        err(`${where}: bad sil`);
    }
  }

  const need = (id: string, where: string) => {
    if (!ids.has(id)) err(`${where}: unknown id ${id}`);
  };
  const g = d.groups;
  if (!g || typeof g.groups !== "object" || !isStrArr(g.order)) err("groups.json: bad shape");
  else {
    for (const [k, v] of Object.entries(g.groups)) if (!(Array.isArray(v) && v.length === 2 && v.every(isStr))) err(`group ${k}: bad entry`);
    for (const k of g.order) if (!g.groups[k]) err(`group order: unknown ${k}`);
  }

  const L = d.links;
  const marriage = (m: Marriage, where: string) => {
    if (!Array.isArray(m) || m.length < 2 || m.length > 3) return err(`${where}: bad marriage`);
    need(m[0], where);
    need(m[1], where);
    if (m.length === 3 && m[2] !== "bet" && m[2] !== "under") err(`${where}: bad marriage type ${m[2]}`);
  };
  const family = (f: Family, where: string) => {
    if (!isStrArr(f.p) || !isStrArr(f.c)) return err(`${where}: p and c must be id lists`);
    f.p.forEach((i) => need(i, where));
    f.c.forEach((i) => need(i, where));
    if (f.bus !== undefined && !isNum(f.bus)) err(`${where}: bad bus`);
    if (f.via !== undefined && !(Array.isArray(f.via) && f.via.length === 2 && f.via.every(isNum))) err(`${where}: bad via`);
    if (f.solid !== undefined && !isNum(f.solid)) err(`${where}: bad solid`);
  };
  L.marriages.forEach((m, i) => marriage(m, `marriage ${i}`));
  L.hiddenMarriages.forEach((m, i) => marriage(m, `hidden marriage ${i}`));
  L.families.forEach((f, i) => family(f, `family ${i}`));
  L.hiddenFamilies.forEach((f, i) => family(f, `hidden family ${i}`));
  const TYPES = ["origin", "desc", "descR", "kin", "tutor", "create"];
  L.links.forEach((k, i) => {
    // A link can start from a couple, written "a+b" (the first Elves).
    k[0].split("+").forEach((x) => need(x, `link ${i}`));
    need(k[1], `link ${i}`);
    if (!TYPES.includes(k[2])) err(`link ${i}: bad type ${k[2]}`);
  });
  L.far.forEach((f, i) => {
    need(f[0], `far ${i}`);
    need(f[1], `far ${i}`);
  });
  L.jumps.forEach((j, i) => {
    j[0].split("+").forEach((x) => need(x, `jump ${i}`));
    need(j[2], `jump ${i}`);
    if (!["up", "down", "left", "right"].includes(j[1])) err(`jump ${i}: bad direction`);
    if (!isStr(j[3])) err(`jump ${i}: bad label`);
  });

  for (const [id, s] of Object.entries(d.dates)) {
    need(id, `dates ${id}`);
    const [b, dd, r] = s.split(" ");
    if (!b || !dd || !DATE_PART.test(b) || !DATE_PART.test(dd)) err(`dates ${id}: bad "${s}"`);
    if (r !== undefined && !/^[YFSTQ]-?\d+-([YFSTQ]-?\d+)?$/.test(r)) err(`dates ${id}: bad reign "${r}"`);
  }

  d.notes.forEach((n, i) => {
    if (!(Array.isArray(n) && n.length === 4 && isNum(n[0]) && isNum(n[1]) && isStr(n[2]) && isStr(n[3]))) err(`note ${i}: bad shape`);
  });
  if (!Array.isArray(d.collections)) err("collections.json is not an array");
  else {
    const seen = new Set<string>();
    for (const c of d.collections) {
      const where = `collection ${(c as { id?: unknown }).id}`;
      if (!isStr(c.id) || !/^[a-z0-9-]+$/.test(c.id)) err(`${where}: id must be lower-case letters, digits and hyphens`);
      if (seen.has(c.id) || ids.has(c.id)) err(`${where}: id is already used`);
      seen.add(c.id);
      if (!isStr(c.name) || !isStr(c.description)) err(`${where}: name and description must be strings`);
      if (c.aka !== undefined && !isStr(c.aka)) err(`${where}: bad aka`);
      if (!isStrArr(c.members) || !c.members.length) err(`${where}: members must be a non-empty list`);
      else for (const m of c.members) if (!ids.has(m)) err(`${where}: unknown member ${m}`);
    }
  }
  return errs;
}

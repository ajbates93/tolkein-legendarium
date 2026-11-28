// Turns a name as a visitor wrote it into people on the tree. Used by the natural-language search box, whose model
// only copies names out of the question; this decides who they mean.
import type { TreePerson, TreeNode } from "./tree";
import { norm, searchNames } from "./search";

export type Resolved =
  | { kind: "one"; id: string }
  | { kind: "many"; ids: string[] }
  | { kind: "none" };

/** Levenshtein distance, stopping early once it exceeds max. */
export function editDistance(a: string, b: string, max = Infinity): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
      best = Math.min(best, cur[j]!);
    }
    if (best > max) return max + 1;
    prev = cur;
  }
  return prev[b.length]!;
}

const clean = (s: string) => norm(s).replace(/[^a-z0-9\s-]/g, " ").replace(/\s+/g, " ").trim();
const akaParts = (n: TreePerson) => (n.aka ? n.aka.split(/\s*,\s*/) : []);
const words = (s: string) => clean(s).split(/[\s-]+/).filter(Boolean);

// Words that describe someone rather than name them, skipped when falling back to single words.
const FILLER = new Set(["the", "a", "an", "of", "son", "daughter", "child", "wife", "husband", "king", "queen", "lord", "lady", "prince", "princess", "steward", "father", "mother", "brother", "sister", "grey", "white", "great", "old", "young", "elder", "younger", "and", "in", "from"]);

/**
 * Who a written name refers to, from the most to the least certain kind of match. If the whole phrase matches
 * nobody ("Gandalf the Grey", "Aragorn son of Arathorn"), the first word that names someone wins.
 */
export function resolveName(nodes: TreeNode[], written: string | null | undefined): Resolved {
  const whole = resolvePhrase(nodes, written);
  if (whole.kind !== "none") return whole;
  const all = words(written ?? "");
  if (all.length < 2) return whole;
  // Exact and whole-word matches only: a misspelling allowance here would turn "Harry" into "Merry".
  for (const w of all.filter((w) => w.length >= 3 && !FILLER.has(w))) {
    const r = resolvePhrase(nodes, w, false);
    if (r.kind !== "none") return r;
  }
  return whole;
}

function resolvePhrase(nodes: TreeNode[], written: string | null | undefined, fuzzy = true): Resolved {
  const q = clean(written ?? "");
  if (!q) return { kind: "none" };
  const people = nodes.filter((n): n is TreePerson => n.kind === "person");
  const pick = (ids: string[]): Resolved | null => (ids.length === 1 ? { kind: "one", id: ids[0]! } : ids.length ? { kind: "many", ids } : null);
  const where = (test: (n: TreePerson) => boolean) => people.filter(test).map((n) => n.id);

  // 1. The full name, or a full alternative name.
  const exact = pick(where((n) => clean(n.name) === q || akaParts(n).some((a) => clean(a) === q)));
  if (exact) return exact;
  // 2. Every word written is a whole word of the name or an alternative name ("Thingol", "Gil-galad").
  const qw = words(q);
  const wordMatch = pick(where((n) => {
    const own = new Set([n.name, ...akaParts(n)].flatMap(words));
    return qw.every((w) => own.has(w));
  }));
  if (wordMatch) return wordMatch;
  if (!fuzzy) return { kind: "none" };
  // 3. Part of a name, for three letters or more.
  if (q.length >= 3) {
    const sub = pick(where((n) => clean(n.name).includes(q) || akaParts(n).some((a) => clean(a).includes(q))));
    if (sub) return sub;
  }
  // 4. A misspelling: the closest names within a small distance.
  const max = q.length <= 4 ? 1 : q.length <= 8 ? 2 : 3;
  let best = max + 1, ids: string[] = [];
  for (const n of people) {
    const cands = [n.name, ...akaParts(n), ...words(n.name)];
    const d = Math.min(...cands.map((c) => editDistance(q, clean(c), max)));
    if (d < best) { best = d; ids = [n.id]; }
    else if (d === best && d <= max) ids.push(n.id);
  }
  return pick(best <= max ? ids : []) ?? { kind: "none" };
}

const QUESTION_START = /^(how|who|whose|what|which|where|when|is|are|was|were|did|does|do|can|could|show|find|tell|locate|related)\b/;

/** Looks like something to ask the model rather than a name to look up. */
export function isQuestionShaped(s: string): boolean {
  const t = s.trim().toLowerCase();
  return t.includes("?") || QUESTION_START.test(t) || /\b(related|relation|kin|cousin|ancestor|descendant)\b/.test(t) || /\s(and|to)\s/.test(t) || t.split(/\s+/).length > 4;
}

/**
 * Type-ahead suggestions: the legacy substring search first; when that finds nobody, the same matching the
 * search box uses for the model's answers, so "Gandalf the Grey" or "Thorin Oakenshield" still suggests someone.
 */
export function suggestNames(nodes: TreeNode[], query: string, limit = 8): TreeNode[] {
  const hits = searchNames(nodes, query, limit);
  if (hits.length || isQuestionShaped(query)) return hits;
  const r = resolveName(nodes, query);
  const ids = r.kind === "one" ? [r.id] : r.kind === "many" ? r.ids : [];
  const byId = new Map(nodes.map((n) => [n.id, n]));
  return ids.slice(0, limit).map((id) => byId.get(id)!);
}

// Name search, ported from the legacy search(): accent-insensitive substring match on name and aka.
import type { TreeNode } from "./tree";

export const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function searchNames(nodes: TreeNode[], query: string, limit = 8): TreeNode[] {
  const v = norm(query.trim());
  if (!v) return [];
  return nodes
    .filter((n) => norm(n.name + " " + ((n.kind === "person" && n.aka) || "")).includes(v))
    .sort((a, b) => norm(a.name).indexOf(v) - norm(b.name).indexOf(v) || a.name.length - b.name.length)
    .slice(0, limit);
}

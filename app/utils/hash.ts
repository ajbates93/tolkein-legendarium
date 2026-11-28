// Links to a person: #aragorn. Underscores in ids become hyphens in the URL.
export const slug = (id: string) => id.replace(/_/g, "-");

/** The id a location hash points at, or null. */
export function idFromHash(hash: string, has: (id: string) => boolean): string | null {
  let h: string;
  try { h = decodeURIComponent((hash || "").replace(/^#/, "")).replace(/-/g, "_"); } catch { return null; }
  if (has(h)) return h;
  const alt = h.replace(/_/g, "-");
  return has(alt) ? alt : null;
}

#!/usr/bin/env node
// Checks that a contributor's pull request only corrects existing data. CI runs it on pull requests from anyone
// but the repository owner; see CONTRIBUTING.md for the rules it enforces.
// Usage: node scripts/check-contribution.mjs <base-ref>   (e.g. origin/main)
//
// Allowed: data/people.json and data/dates.json only. In people.json, the same nodes in the same order, with
// only their text changed. Anything that changes the shape of the tree (new people, relationships, positions,
// groups, captions) goes through an issue instead, because it needs placing by hand.
import { execFileSync } from "node:child_process";

const base = process.argv[2];
if (!base) {
  console.error("Usage: node scripts/check-contribution.mjs <base-ref>");
  process.exit(2);
}

const git = (...args) => execFileSync("git", args, { encoding: "utf8" });
const ALLOWED_FILES = new Set(["data/people.json", "data/dates.json"]);
// Text a contributor may correct. Every other field (id, kind, g, sex, x, y, king, sil) is layout or structure.
const TEXT_FIELDS = new Set(["name", "sub", "title", "aka", "bio", "tags", "fate"]);
const NEW_CHARACTER = "To add a character, open a \"Suggest a missing character\" issue instead.";

const errors = [];
const warnings = [];

const changed = git("diff", "--name-only", `${base}...HEAD`).split("\n").filter(Boolean);
for (const f of changed) {
  if (!ALLOWED_FILES.has(f)) errors.push(`${f}: pull requests may only change data/people.json and data/dates.json.`);
}

if (changed.includes("data/people.json")) {
  const before = JSON.parse(git("show", `${base}:data/people.json`));
  const after = JSON.parse(git("show", "HEAD:data/people.json"));
  if (before.length !== after.length) {
    errors.push(`data/people.json: the number of entries changed (${before.length} to ${after.length}). ${NEW_CHARACTER}`);
  } else {
    before.forEach((old, i) => {
      const cur = after[i];
      if (old.id !== cur.id) {
        errors.push(`data/people.json: entry ${i} was "${old.id}" and is now "${cur.id}". Ids and order must stay the same. ${NEW_CHARACTER}`);
        return;
      }
      for (const k of new Set([...Object.keys(old), ...Object.keys(cur)])) {
        if (TEXT_FIELDS.has(k)) continue;
        if (JSON.stringify(old[k]) !== JSON.stringify(cur[k])) {
          errors.push(`data/people.json: ${old.id}.${k} changed. Only text fields (${[...TEXT_FIELDS].join(", ")}) may be edited.`);
        }
      }
      if (old.name !== cur.name) {
        warnings.push(`${old.id}: name changed from "${old.name}" to "${cur.name}". A longer name makes a wider box; check it does not overlap its neighbours.`);
      }
    });
  }
}

for (const w of warnings) console.log(`::warning::${w}`);
for (const e of errors) console.log(`::error::${e}`);
if (errors.length) {
  console.log(`\n${errors.length} problem(s). See CONTRIBUTING.md for what pull requests can change.`);
  process.exit(1);
}
console.log(`Contribution check passed (${changed.length} file(s) changed).`);

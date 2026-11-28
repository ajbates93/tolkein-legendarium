# Implementation plan: Nuxt rebuild with Canvas rendering and natural-language search

This plan is written for an agent picking the work up cold. Read all of it before starting.

## Summary

Rebuild the existing single-file site as a Nuxt 4 app on Cloudflare Workers. The rebuild must keep every current feature, replace the SVG tree with a Canvas renderer for performance, and add a natural-language search box backed by Claude Haiku 5.5. Work on the `nuxt-rebuild` branch; `main` is deployed and must stay working until cutover.

## Where things stand

- **Live site:** https://tolkien-legendarium.ajbates93.workers.dev/ (Cloudflare Worker named `tolkien-legendarium`, static assets only).
- **Repo:** `ajbates93/tolkein-legendarium`. The repo name is misspelt and is staying that way. The Cloudflare project name is spelt correctly. Do not rename either.
- **Current site:** one file, `public/index.html` (about 180 KB, no build step). It holds the CSS, the data and all behaviour in one inline script. Open it and read it before designing anything; it is the specification.
- **Data size:** 611 entries (about 590 people plus group labels), drawn at fixed x/y positions on a canvas roughly 4,500 by 5,700 units.

### How the current file is organised

All inside one `<script>`, in this order:

| Name | What it holds |
|---|---|
| `GROUPS`, `GORDER` | The 21 peoples (id, label, description) and their button order |
| `p(...)` calls | One per person: id, name, group, sex, x, y, title, biography, and options (`aka`, `tags`, `king`, `sil`) |
| `c(...)` calls | Group label boxes (kind `clan`) |
| `M` | Marriages `[a, b, type?]`; type `bet` = beloved or betrothed (dashed), `under` = line drawn beneath (Túrin and Nienor) |
| `F` | Families `{p: parents, c: children, bus?, via?, solid?}`. `bus` is the y of the horizontal bar. Empty `p` means siblings with no named parent |
| `HID`, `HIDM` | Real parentage and marriages that are not drawn as lines, because the two people sit far apart |
| `K` | Other links `[from, to, type]`: `origin` and `desc`/`descR` (dotted descent), `kin`, `tutor` (red dashed), `create` (blue dotted) |
| `FAR` | Descent through unnamed generations that has no drawn line |
| `J` | "from … / to …" pointer labels that jump to the other half of a split family |
| `NOTES` | Free-floating captions |
| `DT` | Dates as `"born died [reign]"` strings. `Y/F/S/T/Q` prefixes are Years of the Trees and First to Fourth Age. `~` marks an estimate that is used for the timeline and never shown |
| `MARK` | Maps tag text to marker dots (rings, Dragon-helm) |
| `GEN`, `LIFE`, `DEF` | Per-people defaults used to estimate timeline spans for people with no dates |

Derived maps are built after the data: `parents`, `kids`, `spouses`, `betrothed`, `fore` (forebears through unnamed generations), `heirs`. Fate stars (`fate: "a"` alive after the War of the Ring, `"d"` died during it) and Silmaril badges are assigned near the end of the data section.

Key behaviour functions: `lineage`, `paint`, `select`, `fill` (card), `search`, `paintTime` and the `spans` block (timeline), `drawMini`, `climb`/`blood`/`anyPath`/`kinTerm`/`chainRows`/`showRelation` (relationship finder), `setHash`/`readHash` (links to a person).

## Decisions already made

Do not reopen these.

1. **Framework:** Nuxt 4 and Vue. The owner works in Vue.
2. **Hosting:** Cloudflare Workers, using Nuxt's Cloudflare preset so the site and the API route deploy as one Worker.
3. **Rendering:** Canvas for the tree. No WebAssembly.
4. **No Effect.** Plain TypeScript in the server route.
5. **Model:** Claude Haiku 5.5, model id `claude-haiku-5-5`. The owner has an Anthropic API key.
6. **Search scope for version one:** "how is X related to Y" and "find this person". Open questions over the biographies are out of scope.
7. **Abuse protection:** Cloudflare Turnstile on the search endpoint.
8. **Kill switch:** search sits behind one flag that the owner can flip and redeploy.
9. **Map:** out of scope. Do not build it or pick artwork for it.

## Target architecture

```
app/
  pages/index.vue            shell: header, people buttons, key, timeline bar, canvas stage, card
  components/
    TreeCanvas.client.vue    canvas renderer, pan/zoom, hit-testing
    PersonCard.vue           hover and pinned card
    RelationCard.vue         "how are they related" result
    MiniMap.client.vue
    TimelineBar.vue
    AskBox.vue               natural-language search (only rendered when the flag is on)
  composables/
    useTree.ts               loads data, builds relation maps, exposes selection state
    useViewport.ts           pan/zoom transform
  utils/                     pure functions, no DOM: relations, kinship, dates, timeline, layout paths
data/
  people.json, groups.json, links.json, dates.json, notes.json
server/
  api/ask.post.ts            Turnstile check, Haiku call, returns a structured intent
tests/                       Vitest unit tests and golden files
scripts/
  extract-data.mjs           one-off: pulls data out of the old page
  golden.mjs                 one-off: records the old page's answers for tests
```

Prerender the index route. The tree, mini-map and anything touching `window` are client-only.

Verify the current Nuxt and Nitro documentation for the Cloudflare preset name, the `wrangler.jsonc` shape (`main` and `assets` paths under `.output/`), and how runtime config maps to Worker variables. Those details change between releases; do not write them from memory.

## Phases

Do them in order. Each ends with something checkable. Commit at the end of each phase.

### Phase 0: golden record of the current behaviour

Before touching anything, write `scripts/golden.mjs` using Playwright. It loads `public/index.html` and saves to `tests/golden/`:

- **Data dump:** every node with all fields, plus `parents`, `kids`, `spouses`, `betrothed`, `fore`, `heirs` for each id.
- **Relationships:** for at least 60 pairs, the headline sentence and the chain rows that `showRelation` produces. Include these pairs, whose current answers are known:

| Pair | Current headline |
|---|---|
| aragorn, arwen | Aragorn is the husband of Arwen (plus a "distant kin via Eärendil" line) |
| feanor, fingolfin | Fëanor is Fingolfin's half-brother |
| galadriel, arwen | Galadriel is Arwen's grandmother |
| aragorn, elros | Aragorn is a distant descendant of Elros |
| turin, tuor | Túrin is Tuor's 1st cousin |
| gimli, thorin2 | Gimli is Thorin II's 3rd cousin once removed |
| eowyn, theoden | Éowyn is Théoden's niece |
| gandalf, frodo | No family connection is recorded |
| elrond, elros | Elrond is Elros's brother |
| boromir, imrahil | Boromir is Imrahil's nephew |
| aredhel, earendil | great-aunt; chain: Aredhel / sister of Turgon / father of Idril / mother of Eärendil |
| celegorm, olwe | 5 steps by marriage; chain: Celegorm / son of Fëanor / half-brother of Finarfin / husband of Eärwen / daughter of Olwë |

- **Lineage:** the highlighted set for 20 selected people.
- **Timeline:** the visible count and the set of hidden ids at ten years across all ages.
- **Dates:** the card date line for every person that has one.

**Done when:** the golden files exist and are committed.

### Phase 1: scaffold Nuxt on Cloudflare

- Create the Nuxt 4 app in the repo root on `nuxt-rebuild`. Move the old page to `legacy/index.html` and keep it until cutover.
- TypeScript strict. Vitest. No UI library; port the existing CSS, including its design tokens and the light and dark themes.
- Configure the Cloudflare preset and update `wrangler.jsonc`. Keep the Worker name `tolkien-legendarium`.
- Add `.env` to `.gitignore`.

**Done when:** `npm run build` succeeds and `wrangler dev` serves a placeholder page locally.

### Phase 2: extract the data

- Write `scripts/extract-data.mjs`: load the legacy page in Playwright and serialise the data tables listed above into the JSON files under `data/`. Extract from the running page, not by parsing the source text, because several tables are built by code (`chain(...)`, `.push(...)`, the reign-chain block that appends to `DT`).
- Keep every id, coordinate and string exactly. Positions are hand-tuned; do not run an automatic layout.
- Define TypeScript types for each file and validate the JSON against them at build time (a small hand-written check or Zod; no heavier dependency).

**Done when:** a test confirms the JSON reproduces the Phase 0 data dump exactly.

### Phase 3: port the logic as pure functions

Port into `app/utils/`, with no DOM access:

- Relation maps and `siblings`.
- `lineage`.
- Relationship finder: `climb`, `blood`, `anyPath`, `kinTerm`, `step`, `stepG`, `chainRows`, and the decision logic inside `showRelation` (which path is primary, the half-sibling rule, the vague "distant" wording, the rule that a direct ancestor or descendant always wins over a marriage route). Return a data structure, not HTML.
- Dates: parsing `DT`, era labels, the card date line.
- Timeline: the span estimation and the alive-at-year test.
- Line geometry: the functions that turn `M`, `F`, `K`, `J` into path coordinates. Port these exactly, including `bus`, `via`, the tutor curve, and the Mahtan special case.

**Done when:** Vitest passes against every Phase 0 golden file.

### Phase 4: Canvas renderer

Replace the SVG with one `<canvas>` (add a second for the highlight layer only if profiling says it helps).

Must draw, matching the current look:

- Boxes coloured by people, heavier border and fill for rulers, italic names for women, dashed boxes for group labels.
- All line types: child, marriage (double line), beloved (dashed), dotted descent, tutor (red dashed), creation (blue dotted).
- Fate stars, relic marker dots, numbered Silmaril badges.
- "from / to" pointer labels and captions.
- The soft coloured glow behind each people. Render it once to an offscreen canvas and reuse it; the current SVG blur filter is the main cost today.
- Dimmed and highlighted states for lineage, people filter, timeline and relationship routes. Highlighted lines draw on top.
- The two overlays the relationship view adds: the sibling-bar route and the stub from one parent to the point where the child's line drops.

Interaction: drag to pan, wheel and pinch to zoom around the pointer, hit-testing for hover and click on boxes and pointer labels, keyboard focus for accessibility (keep an off-screen list of buttons, one per person, so the tree stays reachable by keyboard and screen reader).

Performance rules: redraw only inside `requestAnimationFrame`; skip anything outside the viewport; handle device pixel ratio; drop text below a zoom level where it is unreadable.

**Done when:** panning the full tree holds 60 frames per second on a mid-range laptop, and side-by-side screenshots with the legacy page match for five regions (Ainur, Elves, Númenor, Gondor and Rohan, Hobbits) in both themes.

### Phase 5: interface parity

Port, behaving as now:

- Hover card and pinned card, with relatives as buttons and the "How is X related to…?" action.
- Name search with accent-insensitive matching.
- People buttons that filter and zoom to the group.
- Collapsible key.
- Timeline bar with slider, era buttons and the "N shown" count.
- Mini-map with click and drag.
- Zoom buttons and Fit.
- Links to a person through the URL hash (`#aragorn`; underscores in ids become hyphens).
- Phone layout: card as a bottom sheet, people buttons in one scrolling row, no sideways page scroll.

**Done when:** a manual pass through every item above matches the live site at desktop and phone widths, in light and dark themes.

### Phase 6: natural-language search

**Flow.** The visitor types a question. The page gets a Turnstile token and posts `{question, token}` to `/api/ask`. The server verifies the token, asks Haiku to turn the question into a structured intent, and returns it. The page resolves the names and runs the existing local logic. The model never computes the relationship itself.

**Intent shape** (enforce with structured outputs):

```json
{ "intent": "relate" | "find" | "unknown", "a": "name or null", "b": "name or null" }
```

**Server route `server/api/ask.post.ts`:**

- Return 404 immediately when the flag is off.
- Reject questions over 200 characters.
- Verify the Turnstile token with Cloudflare's siteverify endpoint before calling the model. Reject on failure.
- Call `claude-haiku-5-5` through the official `@anthropic-ai/sdk` package. Before writing this call, load the `claude-api` skill or read the current Anthropic documentation, and take the request shape from there. Points to get right: use structured outputs (`output_config.format`, or the SDK's `parse` helper) and not assistant prefill, which the model rejects; set effort to `low` for speed; keep `max_tokens` small; check `stop_reason` before reading content, because a refusal returns HTTP 200.
- The system prompt explains the three intents and tells the model to copy names as the visitor wrote them. Do not send the dataset.
- Return only the intent object. Never return the key, the raw model response or stack traces.

**Client `AskBox.vue`:**

- Resolve `a` and `b` against names and `aka` values with the same accent-insensitive matching as the search box, plus a small edit-distance tolerance for misspellings.
- Several people share a name (three called Morwen, two Boromirs, three Faramirs, two Glóins). When a name is ambiguous, show the candidates with their titles and let the visitor choose.
- `relate` calls the relationship finder and shows the normal result card. `find` selects the person. `unknown` shows a short message saying what the box can answer.

**Configuration:**

| Name | Kind | Purpose |
|---|---|---|
| `NUXT_PUBLIC_SEARCH_ENABLED` | Worker variable in `wrangler.jsonc` | The kill switch. `"false"` hides the box and makes the route return 404. Changing it needs a redeploy, which is intended |
| `NUXT_PUBLIC_TURNSTILE_SITE_KEY` | Worker variable | Public Turnstile key |
| `NUXT_TURNSTILE_SECRET_KEY` | Worker secret | Turnstile verification |
| `NUXT_ANTHROPIC_API_KEY` | Worker secret | Anthropic key |

Locally these go in `.env` (not committed). In production the two secrets are set with `wrangler secret put`. Document both in the README. The owner creates the Turnstile widget and supplies its keys; ask for them when you reach this phase.

**Done when:** with the flag on, "How is Ecthelion related to Tata?" and "show me Lúthien" both work end to end on a preview deployment; a request with no valid Turnstile token is rejected; with the flag off and redeployed, the box is gone and the route returns 404.

### Phase 7: cutover

- Update the README (run, deploy, configuration, the flag).
- Deploy a preview and run the Phase 5 checklist against it.
- Ask the owner before merging `nuxt-rebuild` into `main` or deploying to production.
- Remove `legacy/` only after the owner confirms the new site is live and correct.

## Content rules to preserve

These are deliberate. Do not "fix" them.

- Each person appears once. Where the source chart repeats someone, a "from / to" pointer links the two places.
- Orodreth is Angrod's son and Gil-galad is Orodreth's son, following the source chart.
- Finrod and Amarië, and Amroth and Nimrodel, are shown as beloved, not married.
- Númenor's kings are numbered as in *Unfinished Tales*, counting Tar-Ardamin.
- Dates were written from memory and some may be wrong. Do not alter them during the rebuild; note suspected errors in a separate file for the owner.
- Estimated dates (the `~` ones) drive the timeline only and never appear on cards.
- The footer credit to u/PotterGandalf117 and the "unofficial fan project" notice stay.

## Out of scope

The map, open questions over biographies, embeddings or a vector database, user accounts, analytics, any change to the data, and renaming the repo.

## Working rules

- Small commits on `nuxt-rebuild`. Do not push to `main`.
- Do not deploy to production or change Cloudflare settings without the owner's go-ahead.
- Never commit keys. Never print a secret's value.
- If a golden test fails, the port is wrong, not the golden file. Change a golden file only when the owner agrees the old behaviour was a bug.

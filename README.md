# Peoples of Middle-earth

An interactive family tree of every people in Tolkien's legendarium: 667 entries covering the Ainur, Elves, Dwarves, Men, Hobbits, Ents, Eagles and the servants of the Enemy.

Hover a name for a short biography and dates. Select it to trace ancestors and descendants. "How is X related to…?" works out the relationship between any two people, and an optional search box answers the same question typed in plain English. A timeline slider fades everyone not alive in a given year, and a mini-map shows where you are.

## How it is built

The site is a Nuxt 4 app deployed as one Cloudflare Worker, live at https://thelegendarium.app (custom domain, set in `wrangler.jsonc`; the workers.dev address still works). The page is prerendered and served as a static asset; the same Worker runs the one API route, `/api/ask`, behind the natural-language search box.

The tree is drawn on a single `<canvas>`. Everything it draws, and every answer it gives, comes from pure functions in `app/utils/` that were ported from the original single-file page and are tested against a recording of that page's behaviour. The data lives in `data/*.json` with hand-placed coordinates; `shared/data.ts` holds its types and a validator that runs before every build.

The natural-language search sends the visitor's question to Claude Haiku 5.5, which only turns it into `{intent, a, b}` (relate two people, find one, or neither). The page then resolves the names and runs the same relationship finder as the rest of the site, so the model never works out a relationship itself. Cloudflare Turnstile is checked before the model is called, so a blocked request costs nothing.

## Running it

Use Node 24 (`nvm use` reads `.nvmrc`).

```
npm install
npm run dev       # Nuxt dev server with hot reload
npm run preview   # production build served by wrangler dev, as Cloudflare runs it
npm test          # unit tests against the golden record
npm run typecheck
npm run deploy    # build and publish to Cloudflare (needs `wrangler login`)
```

## Configuration

| Name | Kind | Where it is set | Purpose |
|---|---|---|---|
| `NUXT_PUBLIC_SEARCH_ENABLED` | Variable | `vars` in `wrangler.jsonc` | The kill switch for the search box. `"true"` shows it; `"false"` hides it and makes `/api/ask` return 404. |
| `NUXT_PUBLIC_TURNSTILE_SITE_KEY` | Variable | `vars` in `wrangler.jsonc` | Public Turnstile site key. Not a secret. |
| `NUXT_TURNSTILE_SECRET_KEY` | Secret | `wrangler secret put`, `.env` locally | Verifies Turnstile tokens. |
| `NUXT_ANTHROPIC_API_KEY` | Secret | `wrangler secret put`, `.env` locally | Calls Claude Haiku 5.5. |

Locally, put the two secrets in `.env`, which git ignores; both `nuxt dev` and `wrangler dev` read it. In production, set them once with `npx wrangler secret put NUXT_TURNSTILE_SECRET_KEY` and `npx wrangler secret put NUXT_ANTHROPIC_API_KEY`; they carry over to later deploys.

### Turning search on or off

Change `NUXT_PUBLIC_SEARCH_ENABLED` in `wrangler.jsonc` and run `npm run deploy`. A redeploy is needed on purpose: the page is prerendered, so `nuxt.config.ts` reads the flag from `wrangler.jsonc` at build time, and the Worker reads the same value at runtime, which keeps the box and the route in step.

For a local test of the search box with the flag on, Cloudflare's always-pass Turnstile test keys avoid the human check:

```
NUXT_PUBLIC_SEARCH_ENABLED=true NUXT_PUBLIC_TURNSTILE_SITE_KEY=1x00000000000000000000AA npm run build
npx wrangler dev --var NUXT_PUBLIC_SEARCH_ENABLED:true \
  --var NUXT_PUBLIC_TURNSTILE_SITE_KEY:1x00000000000000000000AA \
  --var NUXT_TURNSTILE_SECRET_KEY:1x0000000000000000000000000000000AA
```

## Checks against the original page

The original page is kept in `legacy/index.html` until the rebuild is confirmed live. Three scripts compare against it:

- `npm run golden` records the original page's data, relationships, bloodlines, timeline, cards, drawn geometry and highlight states into `tests/golden/`. The unit tests check the ported code against these files. If a golden test fails, the port is wrong, not the record.
- `node scripts/compare.mjs <url>` screenshots the original and the rebuild at the same view for five regions in both themes, and measures panning frame rate with the CPU throttled.
- Both scripts add `?debug=tree` to the URL, which exposes the page's state as `window.__tree` (it is otherwise only set in `npm run dev`).
- `node scripts/parity.mjs <url>` drives both pages with mouse, keyboard and touch input and compares cards, views, links, the timeline, search and the phone layout.

Run the last two against `npm run preview` (`http://localhost:8787/`) built with `NUXT_PUBLIC_SEARCH_ENABLED=false`, since the name-search checks compare against the original page's search. The header and phone layout now differ from the original on purpose, so the scripts line up the two tree areas (`scripts/align.mjs`) and test the new menus and phone layout on their own terms.

## Sources and credit

The relationships follow the ["Definitive Family Tree of the Tolkien Legendarium"](https://www.reddit.com/r/lotr/comments/13mpqxm/the_definitive_family_tree_of_the_tolkien/) (v7) by u/PotterGandalf117. Biographies and dates summarise J.R.R. Tolkien's published writings and were written from memory, so some dates may be wrong. The hobbit families added later were drawn from the family trees on [The Thain's Book](https://thainsbook.minastirith.cz/), an encyclopedia originally at tuckborough.net, which cites Appendix C of *The Lord of the Rings*; some other dates and parents were also checked against it. The biographies and the layout are our own.

This is an unofficial fan project. It is not affiliated with or endorsed by the Tolkien Estate or Middle-earth Enterprises.

## Contributing

Spotted a mistake, or someone missing? Corrections to the data are welcome; changes to the code are not.

- **Anything:** [open an issue](https://github.com/ajbates93/tolkien-legendarium/issues/new/choose). There is a form for correcting a character and one for suggesting a missing character. No GitHub experience is needed.
- **Text fixes:** biographies, dates, names and titles can also be corrected by pull request to `data/people.json` or `data/dates.json`.

Where Tolkien's writings disagree, the most authoritative published source wins: *The Hobbit* and *The Lord of the Rings*, then *The Silmarillion*, then *Unfinished Tales* and the *Letters*, then *The History of Middle-earth* and later books. [CONTRIBUTING.md](CONTRIBUTING.md) has the full rules.

### For the maintainer

`data/*.json` is the source of truth. The port tests in `tests/logic.test.ts` and `tests/resolve.test.ts` run against a frozen copy of the original page's data (`tests/legacy-dataset.ts`), so editing the data does not break them; `tests/data.test.ts` checks the live data is valid, keeps every original id and still builds.

CI (`.github/workflows/ci.yml`) runs the tests and type check on every pull request. On pull requests from anyone but the owner it also runs `scripts/check-contribution.mjs`, which fails unless the change is limited to the text of existing entries in `data/people.json` and to `data/dates.json`. Every push to `main` deploys to production through Cloudflare Workers Builds (`npm run build`, then `npx wrangler deploy`); other branches get preview builds only. `npm run deploy` is still there for a manual deploy.

## Licence

The code is [MIT](LICENSE). The data in `data/` is [CC BY-SA 4.0](data/LICENSE.md).

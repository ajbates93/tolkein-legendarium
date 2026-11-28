# Review fixes

Four issues found reviewing https://tolkien-legendarium.ajbates93.workers.dev/ at commit 4516f15. Fix each in its own commit. Run the test suite before and after.

## 1. Defect: names with epithets get no suggestion

**Seen:** typing `gandalf the grey` into the search box shows only the "Ask: …" row. No Gandalf suggestion appears. Pressing Enter then triggers Turnstile and a model call for what is just a name.

**Cause (likely):** the type-ahead uses the plain substring search in `app/utils/search.ts`, while the epithet-aware matching added in 02d763b lives in `app/utils/resolve.ts` and is only used after the model replies.

**Fix:** when the substring search returns nothing, run `resolveName` on the typed text and show its matches as suggestions. On Enter, if the whole input resolves to one person locally, select them without calling `/api/ask`. Only send the text to the model when it does not resolve locally.

**Done when:** `gandalf the grey`, `aragorn son of arathorn` and `thorin oakenshield` each suggest the right person and Enter selects them with no network request. `how is aragorn related to elros` still goes to the model. Add unit tests for the three names.

## 2. Defect: the phone card is cut off at the bottom

**Seen:** on a Pixel 7 viewport (412 by 839) in dark mode, opening `/#luthien` shows the card with its last control, "How is Lúthien related to…?", clipped by the bottom of the screen.

**Check first:** whether the card scrolls. If it does, the last control lacks bottom padding or safe-area inset. If it does not, the button cannot be reached.

**Fix:** the card must never extend past the visible stage. Give it a max height within the stage, make its content scroll, and add bottom padding that includes `env(safe-area-inset-bottom)`.

**Done when:** on 412 by 839 and 360 by 640 viewports, every control on Lúthien's and Aragorn's cards can be reached, and nothing is clipped at rest.

## 3. Nit: debug hook exposed in production

`app/components/TreeCanvas.client.vue` sets `window.__tree` unconditionally. Set it only when `import.meta.dev` is true, or behind a query flag that `scripts/compare.mjs` passes. Keep the comparison script working.

## 4. Nit: no security headers

The site sends no Content-Security-Policy or related headers. Add them for all routes (Nitro `routeRules` headers, or a `_headers` file for the static assets; check which applies to prerendered pages on Cloudflare).

- `Content-Security-Policy`: self for scripts, styles, fonts, images and connections, plus what Turnstile needs: `https://challenges.cloudflare.com` for `script-src` and `frame-src`. Nuxt inlines a small config script, so use a hash or nonce for it and avoid `unsafe-inline` for scripts if you can.
- `X-Content-Type-Options: nosniff`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `frame-ancestors 'none'` inside the policy.

**Done when:** the page loads with no policy violations in the console from the site's own code, the Ask flow still completes with Turnstile, and the headers appear on `/` and `/api/ask`.

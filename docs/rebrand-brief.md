# Rebrand brief: Twilight and Star-gold

Recolour the whole site from green to indigo and gold, and ship the new logo. This brief is self-contained.

## Summary

- Work on the `logo` branch. It already holds the new logo, favicon, social card and meta tags, all still in the old green. Build on it; do not start from `main`.
- Change the site's neutral and accent colour tokens, recolour the brand assets, and re-render the PNGs.
- Do not change the 21 people colours, the relic marker colours or the Silmaril colours. They carry meaning on the tree.
- Do not merge to `main` or deploy to production without the owner's go-ahead.

## Why

The owner felt the muted grey-green read as a generic AI-made look. The new palette is richer and suits the subject: stars under a night sky. Avoid orange and clay tones anywhere in the interface chrome.

## The palette

| Name | Hex | Use |
|---|---|---|
| Night indigo | `#15183F` | Dark surfaces; ink on light |
| Royal indigo | `#232A7A` | Icon tile, browser theme colour |
| Violet-blue | `#5A5EE0` | Brand accent (reference value; see tokens for the per-theme shades) |
| Star-gold | `#F5B83D` | The crown star and small highlights only |
| Pale silver | `#F3F1FB` | Lines and text on dark |

Design reference, private to the owner: the "A + D in Twilight and Star-gold" board at https://claude.ai/artifact/BTZ6YQK34YDYQGg5gdvgbt. You do not need it; every value is below.

## 1. Colour tokens

File: `app/assets/css/main.css`. The tokens are defined three times: bare `:root` (light), the `prefers-color-scheme: dark` block, and `:root[data-theme="dark"]`. Change all three, keeping the two dark blocks identical.

| Token | Light: now | Light: new | Dark: now | Dark: new |
|---|---|---|---|---|
| `--bg` | `#eaefec` | `#ecebf5` | `#0e1615` | `#0c0e26` |
| `--surface` | `#fbfcfb` | `#fbfbfe` | `#17211f` | `#15183f` |
| `--ink` | `#17211e` | `#15183f` | `#e7efeb` | `#f3f1fb` |
| `--muted` | `#586862` | `#55587a` | `#9dada7` | `#a9abc9` |
| `--line` | `#3f4d48` | `#3b3f66` | `#b3c1bb` | `#b9bbe0` |
| `--faint` | `#c3cdc8` | `#c9c8de` | `#34433f` | `#2e3263` |
| `--accent` | `#1c6b58` | `#4a4ed6` | `#74d3b8` | `#a9abff` |

Add one new token, `--star`: `#c98f0a` in light, `#f5b83d` in dark. Use it for the logo's crown star (see section 2).

Leave unchanged: every `--g-*`, `--mk-*`, `--sil-*`, `--tutor`, `--create`, `--on-mark`, and the font tokens.

Then search the stylesheet and components for any literal colour that is not a token (shadows aside) and move it onto a token. The canvas reads its colours from these tokens through `readTheme` in `app/utils/render.ts`, so the tree follows automatically.

## 2. Logo in the header

File: `app/pages/index.vue` (the `svg.mark`) and its styles in `main.css`.

- Lines: `currentColor`, which is `--ink`. No change needed.
- Leaf stars (`.mark-leaf`): `--accent`. No change needed.
- Crown star (`.mark-star`): change from `--g-valar` to the new `--star`.

Keep presentation attributes and classes only; no inline `style` attributes, because of the Content-Security-Policy.

## 3. Brand assets

| File | Change |
|---|---|
| `public/favicon.svg` | Tile `#173a31` to `#232A7A`. Lines and side stars `#eef4f1` to `#F3F1FB`. Crown star `#e0b23a` to `#F5B83D` |
| `scripts/brand-images.mjs` | Card background `#10201c` to `#15183F`. Text `#eef4f1` to `#F3F1FB`. Body copy `#9dada7` to `#B9BBE6`. Leaf stars and the small caption `#74d3b8` to `#A9ABFF`. Crown star `#e0b23a` to `#F5B83D`. Apple icon ground `#173a31` to `#232A7A` |
| `nuxt.config.ts` | `theme-color` `#173a31` to `#232A7A` |

Then run `node scripts/brand-images.mjs` to regenerate `public/og.png`, `apple-touch-icon.png` and `favicon-32.png`, and commit the results. It needs Playwright's Chromium and the `@fontsource` packages, both already project dependencies.

## 4. Things that need judgement

These are the places the new accent can collide with colours that already mean something. Check each in both themes and adjust the accent shade, not the meaning-carrying colour, unless noted.

1. **Highlighted lines versus people colours.** Bloodline and relationship routes are drawn in `--accent`. Violet-blue sits close to Gondor (`--g-gondor`), Avari (`--g-avari`) and Sindar (`--g-sindar`). Trace Aragorn's line through Gondor and select a Sindar elf: the route must still stand out from the boxes. If it does not, make highlighted lines thicker or use `--ink` for the route, and tell the owner which you chose.
2. **Creation lines.** `--create` is a blue dotted line (Yavanna to the Ents, Morgoth to the dragons). It must stay distinguishable from accent-coloured routes. If they blur together, shift `--create` towards cyan.
3. **The glow behind each people** is their colour mixed onto `--surface`. On the new indigo dark surface, check that blue and purple peoples (Sindar, Gondor, Avari, Maiar) still read as glows and not as bare background.
4. **Gold is scarce.** Star-gold is for the crown star only. The Valar are already gold (`--g-valar`) and Rohan is dark gold; do not use `--star` for buttons, links or focus rings.
5. **Timeline dimming and the "faded" state** use `--faint`. Confirm faded boxes are still visibly present on both grounds.

## 5. Contrast requirements

Body text and interface labels must reach 4.5:1 against their background; large text and essential line work 3:1. Check at least:

- `--ink` and `--muted` on `--bg` and on `--surface`, both themes.
- `--accent` as link text on `--surface`, both themes.
- `--surface` text on an `--accent` filled button (the pressed state of the people buttons and the Timeline button), both themes.
- Name labels inside people boxes: `--ink` on the box fill, for the darkest fills in dark mode.

If a pair fails, adjust the neutral or accent shade slightly and note the change in the commit message.

## Done when

- Light and dark themes both render with the new palette and no green remains in the chrome. Search the built CSS for the old hex values (`1c6b58`, `74d3b8`, `17211e`, `eaefec`, `173a31`, `10201c`) and find none.
- The theme toggle, system preference and saved choice all still work.
- The header logo, browser tab icon, home-screen icon and social card all show the new colours.
- The five judgement checks above pass, with a line in the hand-over on any you adjusted.
- Contrast requirements are met.
- `npm run build`, `npm test` and `npm run typecheck` pass, and the page loads with no Content-Security-Policy violations from the site's own code.
- Before-and-after screenshots of the Elves region and of a pinned card, in both themes, are attached for the owner.

## Out of scope

Layout, typography, the logo's shape, the people colours, any data, and the social-card URL (the owner will change `SITE_URL` when a custom domain goes live).

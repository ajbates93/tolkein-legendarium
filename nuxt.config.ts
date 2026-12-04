// https://nuxt.com/docs/api/configuration/nuxt-config
import { readFileSync } from "node:fs";
import { validateDataset } from "./shared/data";
import { dataset } from "./shared/dataset";

// wrangler.jsonc is the single place the public flags are set. The index page is prerendered, so its public
// runtime config is fixed at build time; read the same values here so the page and the Worker always agree.
// An environment variable of the same name wins, for local experiments.
function wranglerVars(): Record<string, string> {
  const text = readFileSync(new URL("./wrangler.jsonc", import.meta.url), "utf8");
  // Strip // and /* */ comments that sit outside strings, then trailing commas.
  const json = text
    .replace(/("(?:\\.|[^"\\])*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (_m, str: string | undefined) => str ?? "")
    .replace(/,(\s*[}\]])/g, "$1");
  return (JSON.parse(json) as { vars?: Record<string, string> }).vars ?? {};
}
const vars = wranglerVars();
const pick = (name: string) => process.env[name] ?? vars[name] ?? "";

// Social cards need absolute URLs. Change this if the site moves to a custom domain.
const SITE_URL = "https://thelegendarium.app";
const OG_DESCRIPTION = "An interactive family tree of every people in Tolkien's legendarium. Trace bloodlines and ask how any two people are related.";

export default defineNuxtConfig({
  compatibilityDate: "2026-11-01",
  devtools: { enabled: false },
  // Fonts are served from this site (Fontsource packages of the same Google fonts), not fonts.googleapis.com.
  // The same weights the legacy page loaded: Inter 400/500/600 upright and italic, Marcellus 400.
  css: [
    "@fontsource/inter/400.css",
    "@fontsource/inter/400-italic.css",
    "@fontsource/inter/500.css",
    "@fontsource/inter/500-italic.css",
    "@fontsource/inter/600.css",
    "@fontsource/inter/600-italic.css",
    "@fontsource/marcellus/400.css",
    "~/assets/css/main.css",
  ],
  app: {
    head: {
      htmlAttrs: { lang: "en" },
      title: "Peoples of Middle-earth",
      meta: [
        { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
        {
          name: "description",
          content:
            "An interactive family tree of every people in Tolkien's legendarium: hover for biographies, trace bloodlines, and ask how any two people are related.",
        },
        { name: "color-scheme", content: "light dark" },
        { name: "author", content: "Alex Bates" },
        { name: "theme-color", content: "#232A7A" },
        { property: "og:type", content: "website" },
        { property: "og:site_name", content: "Peoples of Middle-earth" },
        { property: "og:title", content: "Peoples of Middle-earth" },
        { property: "og:description", content: OG_DESCRIPTION },
        { property: "og:url", content: SITE_URL + "/" },
        { property: "og:image", content: SITE_URL + "/og.png" },
        { property: "og:image:width", content: "1200" },
        { property: "og:image:height", content: "630" },
        { property: "og:image:alt", content: "Peoples of Middle-earth: a tree drawn as a family-tree diagram, with stars for leaves." },
        { name: "twitter:card", content: "summary_large_image" },
        { name: "twitter:title", content: "Peoples of Middle-earth" },
        { name: "twitter:description", content: OG_DESCRIPTION },
        { name: "twitter:image", content: SITE_URL + "/og.png" },
      ],
      link: [
        { rel: "icon", type: "image/svg+xml", href: "/favicon.svg" },
        { rel: "icon", type: "image/png", sizes: "32x32", href: "/favicon-32.png" },
        { rel: "apple-touch-icon", sizes: "180x180", href: "/apple-touch-icon.png" },
        { rel: "canonical", href: SITE_URL + "/" },
      ],
      // Apply a visitor's saved light or dark choice before the first paint (see ThemeToggle.vue).
      script: [
        {
          innerHTML:
            "try{var t=localStorage.getItem('theme');if(t==='light'||t==='dark')document.documentElement.dataset.theme=t}catch(e){}",
        },
        // Cloudflare Web Analytics: counts page views without cookies or local storage. The token is public. The script
        // and the endpoint it reports to are allowed in the page's Content-Security-Policy by scripts/csp.mjs.
        {
          src: "https://static.cloudflareinsights.com/beacon.min.js",
          type: "module",
          "data-cf-beacon": JSON.stringify({ token: "9d8991d9f497442cbda7955759f995ed" }),
          tagPosition: "bodyClose",
        },
      ],
    },
  },
  runtimeConfig: {
    // Secrets: set with `wrangler secret put` in production and in .env locally. Never exposed to the page.
    anthropicApiKey: "",
    turnstileSecretKey: "",
    public: {
      searchEnabled: pick("NUXT_PUBLIC_SEARCH_ENABLED") === "true",
      turnstileSiteKey: pick("NUXT_PUBLIC_TURNSTILE_SITE_KEY"),
    },
  },
  routeRules: {
    "/": { prerender: true },
    // On every response. The page's own Content-Security-Policy, with hashes for its inline scripts, is written to
    // _headers by scripts/csp.mjs after the build; it must not be set here too, or responses would carry two.
    "/**": { headers: { "X-Content-Type-Options": "nosniff", "Referrer-Policy": "strict-origin-when-cross-origin" } },
    // The API only returns JSON.
    "/api/**": { headers: { "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'" } },
  },
  nitro: {
    preset: "cloudflare_module",
  },
  typescript: {
    strict: true,
  },
  // Import utils and composables explicitly; the tree's small helper names (top, lit, step…) should not be globals.
  imports: {
    scan: false,
  },
  hooks: {
    // Refuse to build if data/*.json does not match the types in shared/data.ts.
    "build:before"() {
      const errs = validateDataset(dataset);
      if (errs.length) throw new Error("data/*.json is invalid:\n" + errs.slice(0, 20).join("\n"));
    },
  },
});

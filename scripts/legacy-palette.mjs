// Test helper for compare.mjs and parity.mjs. The rebrand changed the site's colours on purpose, so pixel comparisons
// with the legacy page would measure the palette, not the renderer. This puts the legacy palette (and its green
// highlighted routes and stacked light-mode glow) back in the test browser only, so those comparisons still check the drawing.
const LIGHT = "--bg:#eaefec;--surface:#fbfcfb;--canvas:#fbfcfb;--ink:#17211e;--muted:#586862;--line:#3f4d48;--faint:#c3cdc8;--accent:#1c6b58;--route:#1c6b58;--wash:0";
const DARK = "--bg:#0e1615;--surface:#17211f;--canvas:#17211f;--ink:#e7efeb;--muted:#9dada7;--line:#b3c1bb;--faint:#34433f;--accent:#74d3b8;--route:#74d3b8";
const important = (s) => s.split(";").map((d) => d + " !important").join(";");
export function legacyPaletteCss(theme) {
  return `:root,:root[data-theme]{${important(theme === "dark" ? DARK : LIGHT)}}`;
}
/** Add before navigation: applies before the page's scripts read the colours. */
export async function useLegacyPalette(page, theme) {
  await page.addInitScript((css) => {
    const add = () => { const st = document.createElement("style"); st.textContent = css; document.documentElement.appendChild(st); };
    if (document.documentElement) add(); else document.addEventListener("readystatechange", add, { once: true });
  }, legacyPaletteCss(theme));
}

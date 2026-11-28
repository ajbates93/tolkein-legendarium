// Test helper for compare.mjs and parity.mjs: puts the rebuild's tree area exactly where the legacy page's is
// (same top edge to the sub-pixel, same size), and hides controls the legacy page drew outside the tree, so
// screenshots and view maths compare the tree alone. Changes only the test browser, never the site.
export async function alignToLegacy(legacyPage, rebuildPage, width) {
  const L = await legacyPage.evaluate(() => { const r = document.querySelector("#stage").getBoundingClientRect(); return { top: r.top, h: document.querySelector("#stage").clientHeight }; });
  const inject = (top) => rebuildPage.addStyleTag({ content: `header.top{box-sizing:border-box;height:${top}px;overflow:visible}.zoom.on-tree{visibility:hidden}` });
  await inject(L.top);
  const fix = async () => {
    const R = await rebuildPage.evaluate(() => document.querySelector("#stage").clientHeight);
    const vp = rebuildPage.viewportSize();
    if (R !== L.h) await rebuildPage.setViewportSize({ width, height: vp.height + L.h - R });
  };
  await fix();
  // Apply the style before the page's own scripts run on the reload, so anything the app does on load
  // (such as centring on a #hash person) already sees the aligned stage.
  await rebuildPage.addInitScript((top) => {
    const add = () => { const st = document.createElement("style"); st.textContent = `header.top{box-sizing:border-box;height:${top}px;overflow:visible}.zoom.on-tree{visibility:hidden}`; document.documentElement.appendChild(st); };
    if (document.documentElement) add(); else document.addEventListener("readystatechange", add, { once: true });
  }, L.top);
  await rebuildPage.reload();
  await rebuildPage.evaluate(() => document.fonts.ready);
  await inject(L.top);
  await rebuildPage.waitForFunction(() => window.__tree && window.__tree.state.stage.w > 0);
  // The canvas sizes itself from the stage; wait for it to settle after the injected style.
  await rebuildPage.waitForTimeout(300);
  await fix();
  await rebuildPage.waitForTimeout(200);
}

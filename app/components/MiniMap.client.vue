<script setup lang="ts">
// Overview of the whole chart with the current view as a rectangle. Click or drag to move there.
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useTree } from "../composables/useTree";

const T = useTree();
const { state, tree, allBox: box } = T;
const mini = ref<HTMLCanvasElement | null>(null);
let queued = false, s = 1, ox = 0, oy = 0;

function drawMini() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    const c = mini.value;
    if (!c) return;
    const W = c.clientWidth, H = c.clientHeight;
    if (!W) return;
    const dpr = window.devicePixelRatio || 1;
    if (c.width !== Math.round(W * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
    const ctx = c.getContext("2d")!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    s = Math.min(W / (box.x1 - box.x0), H / (box.y1 - box.y0));
    ox = (W - (box.x1 - box.x0) * s) / 2 - box.x0 * s;
    oy = (H - (box.y1 - box.y0) * s) / 2 - box.y0 * s;
    const cs = getComputedStyle(document.documentElement), col: Record<string, string> = {};
    const gone = T.gone.value?.nodes;
    for (const n of tree.nodes) {
      if (n.kind !== "person") continue;
      col[n.g] ||= cs.getPropertyValue("--g-" + n.g).trim();
      ctx.globalAlpha = gone?.has(n.id) ? 0.15 : 0.9;
      ctx.fillStyle = col[n.g]!;
      ctx.fillRect(n.x * s + ox - Math.max(1.2, (n.w * s) / 2), n.y * s + oy - 1.2, Math.max(2.4, n.w * s), 2.4);
    }
    ctx.globalAlpha = 1;
    ctx.strokeStyle = cs.getPropertyValue("--ink").trim();
    ctx.lineWidth = 1.2;
    const { k, tx, ty } = state.view;
    const vx = (-tx / k) * s + ox, vy = (-ty / k) * s + oy, vw = (state.stage.w / k) * s, vh = (state.stage.h / k) * s;
    ctx.strokeRect(Math.max(0.6, vx), Math.max(0.6, vy), Math.min(W - 1.2, vw), Math.min(H - 1.2, vh));
  });
}

function go(e: PointerEvent) {
  const r = mini.value!.getBoundingClientRect();
  const wx = (e.clientX - r.left - ox) / s, wy = (e.clientY - r.top - oy) / s, k = state.view.k;
  T.setView({ k, tx: state.stage.w / 2 - wx * k, ty: state.stage.h / 2 - wy * k });
}
let down = false;
function onDown(e: PointerEvent) {
  down = true;
  mini.value!.setPointerCapture(e.pointerId);
  if (state.view.k < 0.3) T.setView({ ...state.view, k: 0.5 });
  go(e);
}
const onMove = (e: PointerEvent) => down && go(e);
const onUp = () => (down = false);

watch(() => [state.view, state.stage, T.gone.value], drawMini);
const mq = typeof window !== "undefined" ? window.matchMedia("(prefers-color-scheme: dark)") : null;
onMounted(async () => {
  // A .client component renders its template only after mounting.
  await nextTick();
  drawMini();
  window.addEventListener("resize", drawMini);
  mq?.addEventListener("change", drawMini);
  // Redraw when the visitor switches between light and dark.
  themeObserver = new MutationObserver(drawMini);
  themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
});
let themeObserver: MutationObserver | null = null;
onBeforeUnmount(() => {
  themeObserver?.disconnect();
  window.removeEventListener("resize", drawMini);
  mq?.removeEventListener("change", drawMini);
});
</script>

<template>
  <canvas
    id="mini"
    ref="mini"
    aria-label="Overview map; drag to move around the tree"
    @pointerdown="onDown"
    @pointermove="onMove"
    @pointerup="onUp"
    @pointercancel="onUp"
  />
</template>

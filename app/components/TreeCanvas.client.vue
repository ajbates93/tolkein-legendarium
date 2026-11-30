<script setup lang="ts">
// The tree, drawn on one canvas. Redraws only inside requestAnimationFrame, culls what is off screen,
// handles device pixel ratio, and keeps an off-screen list of buttons so every person is reachable by keyboard
// and screen reader.
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useTree } from "../composables/useTree";
import { buildGlow, draw, hitTest, prepareScene, readTheme, type Glow, type Hit, type Theme } from "../utils/render";
import { toWorld } from "../utils/viewport";
import { idFromHash } from "../utils/hash";
import { useRouter } from "#imports";

const T = useTree();
const router = useRouter();
const { state, tree } = T;
const canvas = ref<HTMLCanvasElement | null>(null);
const host = ref<HTMLDivElement | null>(null);
const scene = prepareScene(tree, T.edges, T.jumps, T.glyphs);
let ctx: CanvasRenderingContext2D | null = null;
let theme: Theme | null = null;
let glow: Glow | null = null;
let dpr = 1;
const hoverJump = ref<number | null>(null);
const cursor = ref("grab");

// ---------- drawing ----------
let queued = false;
function redraw() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    if (!ctx || !theme || !state.stage.w) return;
    // While the tree is moving, draw at 1x density: on high-density screens painting every device pixel is the main
    // cost, and nobody reads text mid-drag. The sharp frame is drawn as soon as the gesture ends.
    const scale = state.dragging ? Math.min(dpr, 1) : dpr;
    sizeBacking(scale);
    const rel = T.relation.value;
    draw(ctx, scene, theme, glow, {
      view: state.view, w: state.stage.w, h: state.stage.h, dpr: scale,
      lit: T.litState.value, overlays: rel ? overlayPaths.value : [], gone: T.gone.value,
      selected: state.selected, hover: state.dragging ? null : state.hover, hoverJump: hoverJump.value,
    });
  });
}
const overlayPaths = computed(() => (T.relation.value?.overlays ?? []).map((o) => new Path2D(o.d)));

function refreshTheme() {
  const next = readTheme(document.documentElement, Object.keys(tree.groups.groups));
  if (theme && next.key === theme.key) return;
  theme = next;
  glow = buildGlow(scene, theme);
  redraw();
}

watch(
  () => [state.view, T.litState.value, T.gone.value, state.selected, state.hover, state.dragging, hoverJump.value, T.relation.value],
  redraw,
);

// ---------- size ----------
/** Size the canvas's backing store for a pixel density, only when it changes. */
function sizeBacking(scale: number) {
  const c = canvas.value!, W = Math.round(state.stage.w * scale), H = Math.round(state.stage.h * scale);
  if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
}
function resize() {
  const el = host.value!, c = canvas.value!;
  const w = el.clientWidth, h = el.clientHeight;
  dpr = window.devicePixelRatio || 1;
  c.width = Math.round(w * dpr);
  c.height = Math.round(h * dpr);
  c.style.width = w + "px";
  c.style.height = h + "px";
  const first = !state.stage.w;
  state.stage = { w, h };
  if (first) {
    T.home();
    // During start-up Nuxt briefly rewrites the URL without its #hash, so take the first one from the router.
    void router.isReady().then(() => readHash(router.currentRoute.value.hash));
  }
  redraw();
}

function readHash(hash: string | Event = location.hash) {
  const raw = typeof hash === "string" ? hash : location.hash;
  const coll = T.collections.find((c) => "#" + c.id === raw);
  if (coll) { if (state.collection !== coll.id) T.showCollection(coll.id); return; }
  const id = idFromHash(raw, (i) => i in tree.byId);
  if (id && id !== state.selected) {
    T.select(id);
    T.centre(id);
  }
}

// ---------- pointer ----------
const pts = new Map<number, { x: number; y: number }>();
let dragged = false, pinch = 0;
const local = (e: { clientX: number; clientY: number }) => {
  const r = host.value!.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
};
const hitAt = (e: PointerEvent | MouseEvent): Hit => {
  const p = local(e), w = toWorld(state.view, p.x, p.y);
  return hitTest(scene, w.x, w.y);
};

function onDown(e: PointerEvent) {
  pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
  dragged = false;
  if (pts.size === 2) {
    const [a, b] = [...pts.values()] as [{ x: number; y: number }, { x: number; y: number }];
    pinch = Math.hypot(a.x - b.x, a.y - b.y);
  }
}
function onMove(e: PointerEvent) {
  const p0 = pts.get(e.pointerId);
  if (!p0) {
    // Hover, with a mouse or pen only.
    if (e.pointerType === "touch" || e.target !== canvas.value) return;
    const h = hitAt(e);
    state.hover = h?.kind === "node" ? h.id : null;
    hoverJump.value = h?.kind === "jump" ? h.index : null;
    cursor.value = h ? "pointer" : "grab";
    return;
  }
  const dx = e.clientX - p0.x, dy = e.clientY - p0.y;
  if (pts.size === 1) {
    if (!dragged && Math.hypot(dx, dy) < 5) return;
    dragged = true;
    state.dragging = true;
    cursor.value = "grabbing";
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    T.setView({ ...state.view, tx: state.view.tx + dx, ty: state.view.ty + dy });
  } else if (pts.size === 2) {
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const [a, b] = [...pts.values()] as [{ x: number; y: number }, { x: number; y: number }];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    if (pinch) {
      const c = local({ clientX: (a.x + b.x) / 2, clientY: (a.y + b.y) / 2 });
      T.zoomBy(d / pinch, c.x, c.y);
    }
    pinch = d;
    dragged = true;
    state.dragging = true;
  }
}
function onUp(e: PointerEvent) {
  const had = pts.has(e.pointerId);
  pts.delete(e.pointerId);
  if (pts.size < 2) pinch = 0;
  if (!pts.size) {
    state.dragging = false;
    cursor.value = "grab";
  }
  if (!had || dragged || e.type === "pointercancel" || e.target !== canvas.value) return;
  // A click: follow a pointer label, toggle a person, or clear the selection.
  const h = hitAt(e);
  if (h?.kind === "jump") T.select(h.go, true);
  else if (h?.kind === "node") T.select(h.id === state.selected ? null : h.id);
  else T.select(null);
}
function onLeave() {
  if (pts.size) return;
  state.hover = null;
  hoverJump.value = null;
}
function onWheel(e: WheelEvent) {
  e.preventDefault();
  const p = local(e);
  T.zoomBy(Math.exp(-e.deltaY * 0.0016), p.x, p.y);
}

// ---------- keyboard ----------
const people = tree.nodes;
function onFocus(id: string) {
  if (pts.size) return;
  state.hover = id;
  // Bring a box that is off screen into view, so keyboard users can see what they focused.
  const n = tree.byId[id]!, v = state.view, sx = n.x * v.k + v.tx, sy = n.y * v.k + v.ty;
  if (sx < 0 || sy < 0 || sx > state.stage.w || sy > state.stage.h) T.centre(id);
}
function onBlur(id: string) {
  if (state.hover === id) state.hover = null;
}

// The canvas itself is one tab stop. Arrow keys move between people by position; Enter selects.
const kbFocus = ref<string | null>(null);
function nearestToCentre(): string {
  const v = state.view, cx = (state.stage.w / 2 - v.tx) / v.k, cy = (state.stage.h / 2 - v.ty) / v.k;
  let best = tree.nodes[0]!.id, d = Infinity;
  for (const n of tree.nodes) {
    const dn = Math.hypot(n.x - cx, n.y - cy);
    if (dn < d) { d = dn; best = n.id; }
  }
  return best;
}
/** The closest box in a direction, favouring boxes in line: rows for left and right, generations for up and down. */
function neighbour(id: string, key: string): string | null {
  const a = tree.byId[id]!;
  let best: string | null = null, score = Infinity;
  for (const n of tree.nodes) {
    if (n.id === id) continue;
    const dx = n.x - a.x, dy = n.y - a.y;
    const [along, across] = key === "ArrowRight" ? [dx, dy] : key === "ArrowLeft" ? [-dx, dy] : key === "ArrowDown" ? [dy, dx] : [-dy, dx];
    if (along <= 1) continue;
    const s = along + 3 * Math.abs(across);
    if (s < score) { score = s; best = n.id; }
  }
  return best;
}
function focusNode(id: string) {
  kbFocus.value = id;
  onFocus(id);
}
function onCanvasFocus() {
  if (pts.size) return;
  // Only keyboard focus should show a card. A tap or click also focuses the canvas (after the pointer is released),
  // and without this check tapping empty space to deselect opened the card of whoever was nearest the centre.
  if (!canvas.value?.matches(":focus-visible")) return;
  focusNode(kbFocus.value ?? state.selected ?? nearestToCentre());
}
function onCanvasBlur() {
  if (kbFocus.value && state.hover === kbFocus.value) state.hover = null;
}
function onCanvasKey(e: KeyboardEvent) {
  const cur = kbFocus.value ?? state.selected ?? nearestToCentre();
  if (e.key.startsWith("Arrow")) {
    e.preventDefault();
    const next = neighbour(cur, e.key);
    if (next) focusNode(next);
  } else if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    T.select(cur);
    focusNode(cur);
  } else if (e.key === "+" || e.key === "=") {
    T.zoomBy(1.3);
  } else if (e.key === "-") {
    T.zoomBy(1 / 1.3);
  }
}

// ---------- lifecycle ----------
let ro: ResizeObserver | null = null, mo: MutationObserver | null = null;
const mq = typeof window !== "undefined" ? window.matchMedia("(prefers-color-scheme: dark)") : null;
const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") T.clearAll(); };

onMounted(async () => {
  // A .client component renders its template only after mounting; wait for it before touching refs.
  await nextTick();
  // Hook for scripts/compare.mjs, parity.mjs and debugging: the shared state and actions. Only in development, or
  // when the URL asks for it with ?debug=tree, so production pages don't expose it by default.
  // Read the flag from the router: during start-up Nuxt briefly rewrites the URL without its query.
  if (import.meta.dev || router.currentRoute.value.query.debug === "tree") {
    (window as unknown as { __tree: unknown }).__tree = T;
  }
  ctx = canvas.value!.getContext("2d");
  refreshTheme();
  ro = new ResizeObserver(resize);
  ro.observe(host.value!);
  resize();
  mo = new MutationObserver(refreshTheme);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "class", "style"] });
  mq?.addEventListener("change", refreshTheme);
  document.fonts?.ready.then(() => { scene.jumps.forEach((j) => (j.w = 0)); redraw(); });
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
  window.addEventListener("pointercancel", onUp);
  window.addEventListener("hashchange", readHash);
  document.addEventListener("keydown", onKey);
});
onBeforeUnmount(() => {
  ro?.disconnect();
  mo?.disconnect();
  mq?.removeEventListener("change", refreshTheme);
  window.removeEventListener("pointermove", onMove);
  window.removeEventListener("pointerup", onUp);
  window.removeEventListener("pointercancel", onUp);
  window.removeEventListener("hashchange", readHash);
  document.removeEventListener("keydown", onKey);
});
</script>

<template>
  <div ref="host" class="tree-host">
    <canvas
      id="tree"
      ref="canvas"
      tabindex="0"
      role="application"
      aria-roledescription="family tree"
      aria-label="Family tree of the peoples of Middle-earth. Arrow keys move between people, Enter selects, plus and minus zoom, Escape clears."
      :style="{ cursor }"
      @focus="onCanvasFocus"
      @blur="onCanvasBlur"
      @keydown="onCanvasKey"
      @pointerdown="onDown"
      @pointerleave="onLeave"
      @wheel="onWheel"
    />
    <!-- For screen readers' reading mode. Out of the tab order: the canvas is the one tab stop. -->
    <ul class="sr-only" aria-label="People on the tree">
      <li v-for="n in people" :key="n.id">
        <button
          type="button"
          tabindex="-1"
          :data-id="n.id"
          @focus="onFocus(n.id)"
          @blur="onBlur(n.id)"
          @click="T.select(n.id)"
        >
          {{ n.name }}{{ n.kind === "person" && n.title ? ", " + n.title : "" }}
        </button>
      </li>
      <li v-for="(j, i) in T.jumps" :key="'j' + i">
        <button type="button" tabindex="-1" @click="T.select(j.go, true)">{{ j.text }}</button>
      </li>
    </ul>
  </div>
</template>

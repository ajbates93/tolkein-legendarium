// Canvas renderer for the tree. Mirrors the legacy SVG and its CSS (app/assets/css/main.css, the .node/.e/.blob rules):
// same draw order (glows, lines, boxes, pointer labels, captions), colours, dashes, dimming and highlight rules.
// Takes a 2D context and plain data; holds no state of its own beyond caches the caller passes in.
import type { Tree } from "./tree";
import type { Edge, EdgeClass, Glyph, JumpLabel } from "./geometry";
import type { Lit } from "./highlight";
import type { View } from "./viewport";

// ---------- theme ----------

export interface Theme {
  bg: string; surface: string; ink: string; muted: string; line: string; faint: string; accent: string;
  /** Highlighted lines: bloodlines, relationship routes and their overlays. */
  route: string;
  tutor: string; create: string; onMark: string;
  group: Record<string, string>;
  mark: Record<string, string>;
  sil: string[];
  /** Opacity of the even wash behind each people. 0 draws the stacked glow instead, which builds up in crowded areas. */
  wash: number;
  display: string; body: string;
  /** Changes whenever the colours do; used to invalidate caches. */
  key: string;
}

const MARKS = ["barahir", "thror", "vilya", "narya", "one", "helm"];

/** Reads the CSS custom properties, so the canvas follows the light and dark themes. */
export function readTheme(el: Element, groups: string[]): Theme {
  const cs = getComputedStyle(el);
  const v = (n: string) => cs.getPropertyValue(n).trim();
  const t: Omit<Theme, "key"> = {
    // The tree's own background. The brand indigo stays on the header, menus and cards; the tree sits on a
    // near-neutral ground so the people colours read as intended. Box fills, double-line gaps and marker rims use it.
    bg: v("--bg"), surface: v("--canvas") || v("--surface"), ink: v("--ink"), muted: v("--muted"), line: v("--line"), faint: v("--faint"),
    accent: v("--accent"), route: v("--route") || v("--accent"), tutor: v("--tutor"), create: v("--create"), onMark: v("--on-mark"),
    group: Object.fromEntries(groups.map((g) => [g, v("--g-" + g)])),
    mark: Object.fromEntries(MARKS.map((m) => [m, v("--mk-" + m)])),
    sil: [v("--sil-0"), v("--sil-1"), v("--sil-2")],
    wash: Number(v("--wash")) || 0,
    display: v("--display"), body: v("--body"),
  };
  return { ...t, key: JSON.stringify(t) };
}

function hex(c: string): [number, number, number] {
  let h = c.replace("#", "");
  if (h.length === 3) h = [...h].map((x) => x + x).join("");
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
/** color-mix(in srgb, a p%, b) */
export function mix(a: string, p: number, b: string): string {
  const A = hex(a), B = hex(b);
  return "rgb(" + A.map((x, i) => Math.round(x * p + B[i]! * (1 - p))).join(",") + ")";
}

// ---------- prepared scene ----------

export interface Bounds { x0: number; y0: number; x1: number; y1: number }

/** World-space bounds of SVG path data (M, L, H, V, C, h, v, Z), for culling. */
export function pathBounds(d: string): Bounds {
  const tok = d.match(/[a-zA-Z]|-?\d*\.?\d+(?:e-?\d+)?/g) ?? [];
  let x = 0, y = 0, cmd = "M", i = 0;
  const b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  const add = (px: number, py: number) => {
    b.x0 = Math.min(b.x0, px); b.y0 = Math.min(b.y0, py); b.x1 = Math.max(b.x1, px); b.y1 = Math.max(b.y1, py);
  };
  const num = () => +tok[i++]!;
  while (i < tok.length) {
    if (/[a-zA-Z]/.test(tok[i]!)) cmd = tok[i++]!;
    if (cmd === "Z" || cmd === "z") continue;
    if (cmd === "M" || cmd === "L") { x = num(); y = num(); }
    else if (cmd === "H") x = num();
    else if (cmd === "V") y = num();
    else if (cmd === "h") x += num();
    else if (cmd === "v") y += num();
    else if (cmd === "C") { for (let k = 0; k < 2; k++) add(num(), num()); x = num(); y = num(); }
    else { i++; continue; }
    add(x, y);
  }
  return b;
}

export interface PreparedEdge extends Edge { path: Path2D; b: Bounds }

export interface Scene {
  tree: Tree;
  edges: PreparedEdge[];
  jumps: (JumpLabel & { path: Path2D; w: number })[];
  glyphs: Map<string, Glyph & { fatePath: Path2D | null }>;
}

export function prepareScene(tree: Tree, edges: Edge[], jumps: JumpLabel[], glyphs: Map<string, Glyph>): Scene {
  return {
    tree,
    edges: edges.map((e) => ({ ...e, path: new Path2D(e.d), b: pathBounds(e.d) })),
    jumps: jumps.map((j) => ({ ...j, path: new Path2D(j.stub), w: 0 })),
    glyphs: new Map([...glyphs].map(([id, g]) => [id, { ...g, fatePath: g.fate ? new Path2D(g.fate.d) : null }])),
  };
}

// ---------- glow layer ----------

/** Resolution of the glow layer relative to world units. The glow is a wide blur, so a quarter is plenty. */
const GLOW_SCALE = 0.25;
const GLOW_BLUR = 26; // stdDeviation of the legacy feGaussianBlur
const GLOW_ALPHA = 0.14;
/** How much of the glow's strength is left while a line or relationship is highlighted. */
const GLOW_FOCUS = 0.06 / GLOW_ALPHA;

export interface Glow { canvas: HTMLCanvasElement; x: number; y: number; w: number; h: number; key: string }

/** Draws every people's soft glow once, blurred, to an offscreen canvas. Reused until the theme changes. */
export function buildGlow(scene: Scene, theme: Theme): Glow {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const g of scene.glyphs.values()) if (g.blob) {
    x0 = Math.min(x0, g.blob.x); y0 = Math.min(y0, g.blob.y);
    x1 = Math.max(x1, g.blob.x + g.blob.w); y1 = Math.max(y1, g.blob.y + g.blob.h);
  }
  const pad = GLOW_BLUR * 3;
  x0 -= pad; y0 -= pad; x1 += pad; y1 += pad;
  const W = Math.ceil((x1 - x0) * GLOW_SCALE), H = Math.ceil((y1 - y0) * GLOW_SCALE);
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  if (theme.wash > 0) paintWash(ctx, scene, theme, x0, y0);
  else {
    ctx.setTransform(GLOW_SCALE, 0, 0, GLOW_SCALE, -x0 * GLOW_SCALE, -y0 * GLOW_SCALE);
    ctx.globalAlpha = GLOW_ALPHA;
    for (const n of scene.tree.nodes) {
      const b = scene.glyphs.get(n.id)!.blob;
      if (!b) continue;
      ctx.fillStyle = theme.group[n.g]!;
      ctx.beginPath();
      ctx.roundRect(b.x, b.y, b.w, b.h, b.r);
      ctx.fill();
    }
  }
  const img = ctx.getImageData(0, 0, W, H);
  gaussianBlur(img.data, W, H, GLOW_BLUR * GLOW_SCALE);
  ctx.putImageData(img, 0, 0);
  return { canvas, x: x0, y: y0, w: W / GLOW_SCALE, h: H / GLOW_SCALE, key: theme.key };
}

/**
 * Paints each people as one even wash. Their patches are merged at full strength on a shared scratch canvas, then
 * copied across once at low opacity, so overlaps within a people don't build up to the strength of the box fills.
 * Only the area each people covers is cleared and copied. The caller blurs the result once, for all of them.
 */
function paintWash(ctx: CanvasRenderingContext2D, scene: Scene, theme: Theme, x0: number, y0: number) {
  const W = ctx.canvas.width, H = ctx.canvas.height;
  const peoples = new Map<string, NonNullable<Glyph["blob"]>[]>();
  for (const n of scene.tree.nodes) {
    const b = scene.glyphs.get(n.id)!.blob;
    if (!b) continue;
    const list = peoples.get(n.g);
    if (list) list.push(b); else peoples.set(n.g, [b]);
  }
  const scratch = document.createElement("canvas");
  scratch.width = W; scratch.height = H;
  const sctx = scratch.getContext("2d")!;
  ctx.globalAlpha = theme.wash;
  for (const [g, blobs] of peoples) {
    // This people's bounds in glow pixels, rounded outwards.
    const px = Math.max(0, Math.floor((Math.min(...blobs.map((b) => b.x)) - x0) * GLOW_SCALE));
    const py = Math.max(0, Math.floor((Math.min(...blobs.map((b) => b.y)) - y0) * GLOW_SCALE));
    const pw = Math.min(W, Math.ceil((Math.max(...blobs.map((b) => b.x + b.w)) - x0) * GLOW_SCALE)) - px;
    const ph = Math.min(H, Math.ceil((Math.max(...blobs.map((b) => b.y + b.h)) - y0) * GLOW_SCALE)) - py;
    sctx.setTransform(1, 0, 0, 1, 0, 0);
    sctx.clearRect(px, py, pw, ph);
    sctx.setTransform(GLOW_SCALE, 0, 0, GLOW_SCALE, -x0 * GLOW_SCALE, -y0 * GLOW_SCALE);
    sctx.fillStyle = theme.group[g]!;
    for (const b of blobs) {
      sctx.beginPath();
      sctx.roundRect(b.x, b.y, b.w, b.h, b.r);
      sctx.fill();
    }
    ctx.drawImage(scratch, px, py, pw, ph, px, py, pw, ph);
  }
  // Free the scratch pixels now rather than waiting for garbage collection.
  scratch.width = scratch.height = 0;
}

/** Three box blurs approximate a gaussian. Works on premultiplied-looking data well enough for a soft glow. */
function gaussianBlur(px: Uint8ClampedArray, W: number, H: number, sigma: number) {
  const n = 3, wIdeal = Math.sqrt((12 * sigma * sigma) / n + 1);
  let wl = Math.floor(wIdeal); if (wl % 2 === 0) wl--;
  const m = Math.round((12 * sigma * sigma - n * wl * wl - 4 * n * wl - 3 * n) / (-4 * wl - 4));
  const radii = Array.from({ length: n }, (_, i) => ((i < m ? wl : wl + 2) - 1) / 2);
  // Blur premultiplied channels so transparent pixels do not darken the edges.
  const len = W * H, ch = [new Float32Array(len), new Float32Array(len), new Float32Array(len), new Float32Array(len)];
  for (let i = 0; i < len; i++) {
    const a = px[i * 4 + 3]! / 255;
    ch[0]![i] = px[i * 4]! * a; ch[1]![i] = px[i * 4 + 1]! * a; ch[2]![i] = px[i * 4 + 2]! * a; ch[3]![i] = px[i * 4 + 3]!;
  }
  const tmp = new Float32Array(len);
  for (const c of ch) for (const r of radii) { boxH(c, tmp, W, H, r); boxV(tmp, c, W, H, r); }
  for (let i = 0; i < len; i++) {
    const A = ch[3]![i]!, a = A / 255;
    px[i * 4 + 3] = A;
    if (a > 0) { px[i * 4] = ch[0]![i]! / a; px[i * 4 + 1] = ch[1]![i]! / a; px[i * 4 + 2] = ch[2]![i]! / a; }
  }
}
function boxH(src: Float32Array, dst: Float32Array, W: number, H: number, r: number) {
  const iarr = 1 / (r + r + 1);
  for (let y = 0; y < H; y++) {
    const row = y * W;
    let acc = 0;
    for (let x = -r; x <= r; x++) acc += src[row + Math.min(W - 1, Math.max(0, x))]!;
    for (let x = 0; x < W; x++) {
      dst[row + x] = acc * iarr;
      acc += src[row + Math.min(W - 1, x + r + 1)]! - src[row + Math.max(0, x - r)]!;
    }
  }
}
function boxV(src: Float32Array, dst: Float32Array, W: number, H: number, r: number) {
  const iarr = 1 / (r + r + 1);
  for (let x = 0; x < W; x++) {
    let acc = 0;
    for (let y = -r; y <= r; y++) acc += src[Math.min(H - 1, Math.max(0, y)) * W + x]!;
    for (let y = 0; y < H; y++) {
      dst[y * W + x] = acc * iarr;
      acc += src[Math.min(H - 1, y + r + 1) * W + x]! - src[Math.max(0, y - r) * W + x]!;
    }
  }
}

// ---------- drawing ----------

export interface DrawState {
  view: View;
  /** Stage size in CSS pixels. */
  w: number;
  h: number;
  dpr: number;
  lit: Lit | null;
  /** Relationship overlay paths, drawn highlighted. */
  overlays: Path2D[];
  gone: { nodes: Set<string>; edges: Set<number> } | null;
  selected: string | null;
  /** Hovered or keyboard-focused person: heavier border. */
  hover: string | null;
  /** Hovered pointer label index: accent colour and underline. */
  hoverJump: number | null;
}

/** Below this zoom, text is too small to read and is skipped. */
export const TEXT_MIN_ZOOM = 0.28;

const EDGE_STYLE: Record<EdgeClass, { w: number; dash: number[]; round: boolean }> = {
  "": { w: 1.6, dash: [], round: false },
  m1: { w: 5.5, dash: [], round: false },
  m2: { w: 2, dash: [], round: false },
  bet: { w: 2.4, dash: [7, 5], round: false },
  dot: { w: 2, dash: [2, 5], round: true },
  tutor: { w: 1.6, dash: [6, 4], round: false },
  create: { w: 2, dash: [2, 5], round: true },
};

const font = (style: string, weight: number, size: number, family: string) => `${style} ${weight} ${size}px ${family}`;

/** Sets letter spacing where the browser supports it on canvas. */
function spacing(ctx: CanvasRenderingContext2D, px: number) {
  const c = ctx as CanvasRenderingContext2D & { letterSpacing?: string };
  if ("letterSpacing" in c) c.letterSpacing = px + "px";
}

export function draw(ctx: CanvasRenderingContext2D, scene: Scene, theme: Theme, glow: Glow | null, s: DrawState) {
  const { view: v, dpr } = s;
  const T = theme, focus = !!s.lit;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.globalAlpha = 1;
  ctx.fillStyle = T.surface;
  ctx.fillRect(0, 0, s.w, s.h);
  ctx.setTransform(dpr * v.k, 0, 0, dpr * v.k, dpr * v.tx, dpr * v.ty);

  // Visible world rectangle, with a margin for strokes and glows.
  const m = 40 / v.k;
  const vx0 = -v.tx / v.k - m, vy0 = -v.ty / v.k - m, vx1 = (s.w - v.tx) / v.k + m, vy1 = (s.h - v.ty) / v.k + m;
  const visible = (b: Bounds) => b.x1 >= vx0 && b.x0 <= vx1 && b.y1 >= vy0 && b.y0 <= vy1;

  // Glows.
  if (glow) {
    ctx.globalAlpha = focus ? GLOW_FOCUS : 1;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(glow.canvas, glow.x, glow.y, glow.w, glow.h);
    ctx.globalAlpha = 1;
  }

  // Lines: dim ones first, then highlighted ones on top, as paint() reorders the SVG.
  const edgeColour = (e: PreparedEdge, on: boolean, gone: boolean) => {
    if (focus && on && e.cls !== "m2" && e.cls !== "tutor" && e.cls !== "create") return T.route;
    if (gone || (focus && !on)) return e.cls === "m2" ? T.surface : T.faint;
    return e.cls === "m2" ? T.surface : e.cls === "tutor" ? T.tutor : e.cls === "create" ? T.create : T.line;
  };
  const strokeEdge = (e: PreparedEdge, colour: string, width?: number) => {
    const st = EDGE_STYLE[e.cls];
    ctx.strokeStyle = colour;
    ctx.lineWidth = width ?? st.w;
    ctx.setLineDash(st.dash);
    ctx.lineCap = st.round ? "round" : "butt";
    ctx.lineJoin = "round";
    ctx.stroke(e.path);
  };
  const litEdges: number[] = [];
  scene.edges.forEach((e, i) => {
    if (!visible(e.b)) return;
    const on = !!s.lit?.edges.has(i);
    if (on) { litEdges.push(i); return; }
    strokeEdge(e, edgeColour(e, false, !!s.gone?.edges.has(i)));
  });
  for (const i of litEdges) strokeEdge(scene.edges[i]!, edgeColour(scene.edges[i]!, true, !!s.gone?.edges.has(i)));
  ctx.setLineDash([]);
  ctx.lineCap = "butt";
  ctx.strokeStyle = T.route;
  ctx.lineWidth = 1.6;
  for (const p of s.overlays) ctx.stroke(p);
  ctx.lineWidth = 2.6;
  for (const d of s.lit?.stubs ?? []) ctx.stroke(new Path2D(d));

  // Boxes.
  const showText = v.k >= TEXT_MIN_ZOOM;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  for (const n of scene.tree.nodes) {
    const g = scene.glyphs.get(n.id)!, bx = g.box;
    if (!visible({ x0: bx.x - 20, y0: bx.y - 20, x1: bx.x + bx.w + 20, y1: bx.y + bx.h + 20 })) continue;
    const gone = !!s.gone?.nodes.has(n.id);
    ctx.globalAlpha = gone ? 0.1 : focus && !s.lit!.nodes.has(n.id) ? 0.22 : 1;
    const c = T.group[n.g]!, clan = n.kind === "clan", king = n.kind === "person" && !!n.king;
    const sel = n.id === s.selected, hov = n.id === s.hover;
    ctx.beginPath();
    ctx.roundRect(bx.x, bx.y, bx.w, bx.h, bx.r);
    ctx.fillStyle = clan ? T.surface : mix(c, king ? 0.42 : 0.22, T.surface);
    ctx.fill();
    ctx.strokeStyle = sel ? T.ink : c;
    ctx.lineWidth = sel || hov ? 3.4 : clan ? 1.2 : king ? 3 : 1.6;
    ctx.setLineDash(clan ? [4, 3] : []);
    ctx.stroke();
    ctx.setLineDash([]);

    if (showText) {
      ctx.fillStyle = T.ink;
      for (const t of g.texts) {
        if (clan && t.sub) { ctx.font = font("normal", 400, 10, T.body); spacing(ctx, 0.2); ctx.fillStyle = T.muted; }
        else if (clan) { ctx.font = font("normal", 400, 14, T.display); spacing(ctx, 0.42); ctx.fillStyle = T.ink; }
        else { ctx.font = font(n.sex === "f" ? "italic" : "normal", 600, 11.5, T.body); spacing(ctx, 0.69); ctx.fillStyle = T.ink; }
        ctx.fillText(t.text, t.x, t.y);
      }
    }
    if (g.fatePath) {
      ctx.fillStyle = g.fate!.kind === "a" ? T.surface : T.ink;
      ctx.strokeStyle = T.ink;
      ctx.lineWidth = 1.1;
      ctx.lineJoin = "round";
      ctx.fill(g.fatePath);
      ctx.stroke(g.fatePath);
    }
    for (const mk of g.marks) {
      ctx.beginPath();
      ctx.arc(mk.cx, mk.cy, mk.r, 0, Math.PI * 2);
      ctx.fillStyle = mk.mark === "nenya" ? T.surface : mk.mark === "nine" ? T.ink : T.mark[mk.mark]!;
      ctx.strokeStyle = mk.mark === "nenya" ? T.ink : T.surface;
      ctx.lineWidth = 1.2;
      ctx.fill();
      ctx.stroke();
    }
    for (const sl of g.sils) {
      ctx.beginPath();
      ctx.arc(sl.cx, sl.cy, sl.r, 0, Math.PI * 2);
      ctx.fillStyle = T.sil[sl.jewel]!;
      ctx.strokeStyle = T.surface;
      ctx.lineWidth = 1;
      ctx.fill();
      ctx.stroke();
      if (showText) {
        ctx.font = font("normal", 700, 8.5, T.body);
        spacing(ctx, 0);
        ctx.fillStyle = T.onMark;
        ctx.fillText(String(sl.order), sl.cx, sl.cy + 3);
      }
    }
  }

  // Pointer labels ("from … / to …"). Their stubs are drawn with the lines above.
  ctx.font = font("italic", 400, 10, T.body);
  spacing(ctx, 0);
  scene.jumps.forEach((j, i) => {
    if (!j.w) j.w = ctx.measureText(j.text).width;
    if (!showText) return;
    const x0 = j.anchor === "start" ? j.x : j.anchor === "end" ? j.x - j.w : j.x - j.w / 2;
    if (!visible({ x0, y0: j.y - 12, x1: x0 + j.w, y1: j.y + 4 })) return;
    ctx.globalAlpha = focus && !s.lit!.jumps.has(i) ? 0.3 : 1;
    const hov = s.hoverJump === i;
    ctx.fillStyle = hov ? T.accent : T.muted;
    ctx.textAlign = j.anchor === "middle" ? "center" : j.anchor === "start" ? "left" : "right";
    ctx.fillText(j.text, j.x, j.y);
    if (hov) ctx.fillRect(x0, j.y + 1.5, j.w, 0.8);
  });

  // Captions.
  if (showText) {
    ctx.globalAlpha = focus ? 0.3 : 1;
    ctx.fillStyle = T.muted;
    for (const [x, y, text, cls] of scene.tree.notes) {
      if (!visible({ x0: x - 400, y0: y - 20, x1: x + 400, y1: y + 10 })) continue;
      ctx.font = cls ? font("italic", 400, 10, T.body) : font("normal", 400, 15, T.display);
      ctx.textAlign = cls ? "left" : "center";
      ctx.fillText(text, x, y);
    }
  }
  ctx.globalAlpha = 1;
  ctx.textAlign = "center";
}

// ---------- hit testing ----------

export type Hit = { kind: "node"; id: string } | { kind: "jump"; index: number; go: string } | null;

/** What is under a world point: a pointer label first (it sits above the boxes), then the top-most box. */
export function hitTest(scene: Scene, x: number, y: number): Hit {
  for (let i = scene.jumps.length - 1; i >= 0; i--) {
    const j = scene.jumps[i]!;
    if (!j.w) continue;
    const x0 = j.anchor === "start" ? j.x : j.anchor === "end" ? j.x - j.w : j.x - j.w / 2;
    if (x >= x0 - 2 && x <= x0 + j.w + 2 && y >= j.y - 11 && y <= j.y + 4) return { kind: "jump", index: i, go: j.go };
  }
  const nodes = scene.tree.nodes;
  for (let i = nodes.length - 1; i >= 0; i--) {
    const b = scene.glyphs.get(nodes[i]!.id)!.box;
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return { kind: "node", id: nodes[i]!.id };
  }
  return null;
}

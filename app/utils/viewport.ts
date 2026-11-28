// Pan and zoom maths from the legacy page. A view maps world to screen: screen = world * k + (tx, ty).
import type { Box } from "./geometry";

export interface View { k: number; tx: number; ty: number }

export const K_MIN = 0.06;
export const K_MAX = 3;

/** Fit a box into a W×H stage, never zooming in past maxK. */
export function fitBox(b: Box, W: number, H: number, maxK = 3): View {
  const k = Math.min(maxK || 3, W / (b.x1 - b.x0), H / (b.y1 - b.y0));
  return { k, tx: (W - (b.x1 + b.x0) * k) / 2, ty: (H - (b.y1 + b.y0) * k) / 2 };
}

/**
 * The opening view: the top of the chart (Eru Ilúvatar, with Melkor and Manwë either side), zoomed in far enough
 * for names to be read. The legacy page opened at 0.4-0.62, where names were 4-7 px tall and read as a blur.
 */
export const HOME = { x: 2500, top: -735, kDesktop: 0.85, kPhone: 0.75 };
export function homeView(_all: Box, W: number): View {
  const k = W < 700 ? HOME.kPhone : HOME.kDesktop;
  return { k, tx: W / 2 - HOME.x * k, ty: 48 - HOME.top * k };
}

/** The legacy page's opening view, kept for comparing against it. */
export function legacyHomeView(all: Box, W: number): View {
  let k: number, tx: number;
  if (W < 700) { k = 0.55; tx = W / 2 - 1105 * k; }
  else { k = Math.min(0.62, Math.max(0.4, W / 3300)); tx = W / 2 - 1800 * k; }
  return { k, tx, ty: 40 - all.y0 * k };
}

/** Centre a point a little above the middle, zooming in to at least 0.95. */
export function centreOn(v: View, x: number, y: number, W: number, H: number): View {
  const k = Math.max(v.k, 0.95);
  return { k, tx: W / 2 - x * k, ty: H * 0.42 - y * k };
}

/** Zoom by factor f around screen point (cx, cy), clamped to [K_MIN, K_MAX]. */
export function zoomAt(v: View, f: number, cx: number, cy: number): View {
  const nk = Math.min(K_MAX, Math.max(K_MIN, v.k * f));
  f = nk / v.k;
  return { k: nk, tx: cx - (cx - v.tx) * f, ty: cy - (cy - v.ty) * f };
}

export const toWorld = (v: View, sx: number, sy: number) => ({ x: (sx - v.tx) / v.k, y: (sy - v.ty) / v.k });

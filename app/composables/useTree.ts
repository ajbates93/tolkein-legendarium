// Shared state for the tree page: the model, what is selected, hovered or compared, the timeline, and the view.
// One instance for the page. The canvas, card, mini-map and controls all read and change it through here.
import { computed, reactive, shallowRef } from "vue";
import { dataset } from "../../shared/dataset";
import { buildTree, lineage, type TreeNode } from "../utils/tree";
import { bbox, buildEdges, buildJumps, glyph } from "../utils/geometry";
import { goneAt, groupSet, lit } from "../utils/highlight";
import { relate, type Relation } from "../utils/relations";
import type { Collection } from "../../shared/data";
import { TSTART } from "../utils/timeline";
import { centreOn, fitBox, homeView, zoomAt, type View } from "../utils/viewport";
import { slug } from "../utils/hash";

const tree = buildTree(dataset);
const edges = buildEdges(tree);
const jumps = buildJumps(tree);
const glyphs = new Map(tree.nodes.map((n) => [n.id, glyph(n)]));
const allBox = bbox(tree.nodes);

const state = reactive({
  /** Pinned person: their bloodline is highlighted and their card stays open. */
  selected: null as string | null,
  /** Collection being shown (the Istari, the Fellowship…), by id. */
  collection: null as string | null,
  /** People button that is on. */
  groupFocus: null as string | null,
  /** Person under the pointer or keyboard focus. Shows a card without changing the highlight. */
  hover: null as string | null,
  /** First person picked for "How is X related to…?", waiting for the second. */
  relFrom: null as string | null,
  timeOn: false,
  year: TSTART,
  view: { k: 1, tx: 0, ty: 0 } as View,
  stage: { w: 0, h: 0 },
  /** True while the pointer is dragging the tree; hides the hover card. */
  dragging: false,
});
/** The relationship being shown, if any. */
const relation = shallowRef<Relation | null>(null);

const collections = dataset.collections;
const collection = computed(() => collections.find((c) => c.id === state.collection) ?? null);

/** The highlight set, in the legacy page's priority: a relationship, then a selected person, then a people. */
const highlightSet = computed<Set<string> | null>(() => {
  if (relation.value) return new Set(relation.value.highlight);
  if (state.selected && tree.byId[state.selected]?.kind === "person") return lineage(tree, state.selected);
  if (collection.value) return new Set(collection.value.members);
  if (state.groupFocus) return groupSet(tree, state.groupFocus);
  return null;
});
const litState = computed(() => (highlightSet.value ? lit(tree, edges, jumps, highlightSet.value) : null));
const gone = computed(() => (state.timeOn ? goneAt(tree, edges, state.year) : null));
const shownCount = computed(() => (gone.value ? tree.nodes.filter((n) => n.kind === "person").length - gone.value.nodes.size : 0));

/** What the card shows: a hovered person, else the selected person, else the relationship. */
const cardView = computed<
  | { kind: "person"; node: TreeNode; pinned: boolean }
  | { kind: "relation"; relation: Relation }
  | { kind: "collection"; collection: Collection }
  | null
>(() => {
  const h = state.hover && !state.dragging ? tree.byId[state.hover] : null;
  if (h) return { kind: "person", node: h, pinned: h.id === state.selected };
  // While "How is X related to…?" waits for its second person, the pinned card steps aside so it cannot cover the
  // people nearby; the hint bar says what to do. It comes back if the comparison is cancelled.
  if (state.relFrom) return null;
  if (state.selected) return { kind: "person", node: tree.byId[state.selected]!, pinned: true };
  if (relation.value) return { kind: "relation", relation: relation.value };
  if (collection.value) return { kind: "collection", collection: collection.value };
  return null;
});

function setHash(id: string | null) {
  if (typeof window === "undefined") return;
  const want = id ? "#" + slug(id) : "";
  try {
    if (location.hash !== want && (want || location.hash)) history.replaceState(null, "", want || location.pathname + location.search);
  } catch {
    try { location.hash = id ? slug(id) : ""; } catch { /* ignore */ }
  }
}

const setView = (v: View) => { state.view = v; };
const W = () => state.stage.w, H = () => state.stage.h;

function centre(id: string) {
  const n = tree.byId[id]!;
  setView(centreOn(state.view, n.x, n.y, W(), H()));
}

/** Select a person (or clear with null). If a comparison is waiting, this picks its second person instead. */
function select(id: string | null, move = false) {
  if (state.relFrom && id && id !== state.relFrom && tree.byId[id]?.kind === "person") {
    const a = state.relFrom;
    state.relFrom = null;
    showRelation(a, id);
    setHash(null);
    return;
  }
  relation.value = null;
  state.collection = null;
  state.selected = id;
  state.hover = null;
  if (id && move) centre(id);
  setHash(id);
}

/** Card offset from the stage's left edge, so a relationship route is not hidden behind the card. */
let cardWidth = 330;
const setCardWidth = (w: number) => { cardWidth = w; };

function showRelation(a: string, b: string) {
  const r = relate(tree, a, b);
  state.selected = null;
  state.hover = null;
  state.collection = null;
  relation.value = r;
  if (r.path.length) {
    let v = fitBox(bbox(r.path.map((i) => tree.byId[i]!)), W(), H(), 1);
    if (W() > 820) {
      const pad = cardWidth + 24;
      v = zoomAt(v, (W() - pad) / W(), W() / 2, H() / 2);
      v = { ...v, tx: v.tx + pad / 2 };
    }
    setView(v);
  }
}

/** Show a collection: highlight its members, fit them in view and open its card. */
function showCollection(id: string) {
  const c = collections.find((x) => x.id === id);
  if (!c) return;
  state.relFrom = null;
  relation.value = null;
  state.selected = null;
  state.hover = null;
  state.groupFocus = null;
  state.collection = id;
  setHash(id);
  let v = fitBox(bbox(c.members.map((m) => tree.byId[m]!)), W(), H(), 1);
  if (W() > 820) {
    const pad = cardWidth + 24;
    v = zoomAt(v, (W() - pad) / W(), W() / 2, H() / 2);
    v = { ...v, tx: v.tx + pad / 2 };
  }
  setView(v);
}

function startRelate(id: string) {
  state.relFrom = id;
  relation.value = null;
}

function toggleGroup(g: string) {
  const off = state.groupFocus === g && !state.selected && !relation.value;
  state.groupFocus = off ? null : g;
  state.collection = null;
  state.selected = null;
  relation.value = null;
  setHash(null);
  if (!off) setView(fitBox(bbox(tree.nodes.filter((n) => n.g === g && n.kind === "person")), W(), H(), 1));
}

/** Close everything, as Escape does. */
function clearAll() {
  state.relFrom = null;
  select(null);
}

const home = () => setView(homeView(allBox, W()));
const fitAll = () => setView(fitBox(allBox, W(), H()));
const zoomBy = (f: number, cx = W() / 2, cy = H() / 2) => setView(zoomAt(state.view, f, cx, cy));

export function useTree() {
  return {
    tree, edges, jumps, glyphs, allBox, collections, collection,
    state, relation, highlightSet, litState, gone, shownCount, cardView,
    select, showRelation, showCollection, startRelate, toggleGroup, clearAll, centre, setView, home, fitAll, zoomBy, setCardWidth,
  };
}

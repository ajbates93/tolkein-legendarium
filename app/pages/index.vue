<script setup lang="ts">
// The page shell. Markup and ids follow the legacy page so its CSS applies unchanged.
import { computed, nextTick, ref, watch } from "vue";
import { useTree } from "../composables/useTree";
import { bbox } from "../utils/geometry";
import { fitBox } from "../utils/viewport";

const T = useTree();
const { state, tree } = T;

// ---------- card ----------
const card = ref<HTMLElement | null>(null);
const cardPos = ref({ left: 12, top: 12 });
const cardColour = computed(() => {
  const v = T.cardView.value;
  return v?.kind === "person" ? `var(--g-${v.node.g})` : "var(--accent)";
});

/** The box as the legacy page measured it: its SVG group, so the fate star and markers count. Stage pixels. */
function nodeRect(id: string) {
  const g = T.glyphs.get(id)!, { k, tx, ty } = state.view;
  let x0 = g.box.x, y0 = g.box.y, x1 = g.box.x + g.box.w, y1 = g.box.y + g.box.h;
  const grow = (cx: number, cy: number, r: number) => {
    x0 = Math.min(x0, cx - r); y0 = Math.min(y0, cy - r); x1 = Math.max(x1, cx + r); y1 = Math.max(y1, cy + r);
  };
  if (g.fate) grow(g.box.x, g.box.y, 7);
  for (const m of g.marks) grow(m.cx, m.cy, m.r);
  for (const s of g.sils) grow(s.cx, s.cy, s.r);
  return { left: x0 * k + tx, right: x1 * k + tx, top: y0 * k + ty, bottom: y1 * k + ty };
}

/** Beside the box if there is room, else the other side, else below or above it. Ported from place(). */
function place() {
  const v = T.cardView.value, el = card.value;
  if (!el || !v) return;
  if (v.kind === "relation") { cardPos.value = { left: 12, top: 12 }; return; }
  // The legacy page measured the stage's outer box here (borders included), unlike everywhere else.
  const S = document.getElementById("stage")!.getBoundingClientRect();
  const r = nodeRect(v.node.id);
  const cw = el.offsetWidth, ch = el.offsetHeight;
  let left = r.right + 14;
  if (left + cw > S.width - 8) left = r.left - cw - 14;
  if (left < 8) left = Math.max(8, Math.min(S.width - cw - 8, r.left));
  let top = Math.max(8, Math.min(S.height - ch - 8, r.top - 12));
  if (left < r.right && left + cw > r.left) {
    top = r.bottom + 10;
    if (top + ch > S.height - 8) top = Math.max(8, r.top - ch - 10);
  }
  cardPos.value = { left, top };
}

// On phones the card is a bottom sheet over the lower part of the tree. When one opens, move the view so the
// selected person, or the whole relationship route, sits in the space above it.
const PHONE = "(max-width: 640px)";
function keepClearOfSheet() {
  const v = T.cardView.value, el = card.value;
  if (!v || !el || !window.matchMedia(PHONE).matches) return;
  const room = el.offsetTop - 8, W = state.stage.w;
  if (room < 80) return;
  if (v.kind === "relation") {
    if (v.relation.path.length) T.setView(fitBox(bbox(v.relation.path.map((i) => tree.byId[i]!)), W, room, 1));
    return;
  }
  const r = nodeRect(v.node.id);
  if (r.top >= 8 && r.bottom <= room && r.left >= 0 && r.right <= W) return;
  const { k, tx, ty } = state.view, n = v.node;
  const nx = r.left >= 0 && r.right <= W ? tx : W / 2 - n.x * k;
  T.setView({ k, tx: nx, ty: ty + (room / 2 - (r.top + r.bottom) / 2) });
}

// A hover card is placed once; a pinned card follows the tree as it moves.
watch(
  () => [T.cardView.value?.kind === "person" ? T.cardView.value.node.id : T.cardView.value, T.cardView.value?.kind === "person" && T.cardView.value.pinned],
  () => nextTick(() => { place(); keepClearOfSheet(); }),
);
watch(() => state.view, () => { const v = T.cardView.value; if (v?.kind === "person" && v.pinned) place(); });
watch(card, (el) => { if (el) T.setCardWidth(el.offsetWidth); });

// ---------- comparison hint ----------
const relFromName = computed(() => (state.relFrom ? tree.byId[state.relFrom]!.name : ""));
function cancelRelate() { state.relFrom = null; }

function toggleTime() { state.timeOn = !state.timeOn; }

/** On phones the footer folds into one "About this chart" line. */
const aboutOpen = ref(false);

</script>

<template>
  <div class="app">
    <header class="bar">
      <h1>Peoples of Middle-earth</h1>
      <p class="lede">From the Music of the Ainur to the Fourth Age. Hover a name for its story; select it to trace the bloodline. Select a people to jump to it.</p>
      <div class="tools">
        <SearchBox />
        <div class="zoom">
          <button id="zout" type="button" aria-label="Zoom out" @click="T.zoomBy(1 / 1.3)">−</button>
          <button id="zin" type="button" aria-label="Zoom in" @click="T.zoomBy(1.3)">+</button>
          <button id="zfit" type="button" @click="T.fitAll()">Fit</button>
          <button id="tbtn" type="button" :aria-pressed="state.timeOn" @click="toggleTime">Timeline</button>
        </div>
      </div>
    </header>
    <div class="bar key">
      <div id="chips" class="chiprow">
        <button
          v-for="g in tree.groups.order"
          :key="g"
          type="button"
          class="chip"
          :style="{ '--c': `var(--g-${g})` }"
          :title="tree.groups.groups[g]![1]"
          :aria-pressed="state.groupFocus === g && !state.selected"
          @click="T.toggleGroup(g)"
        >
          {{ tree.groups.groups[g]![0] }}
        </button>
      </div>
      <details class="keybox"><summary>Key to lines and symbols</summary><div class="lines">
        <span><svg><line class="e" x1="0" y1="5" x2="30" y2="5" /></svg>Child</span>
        <span><svg><line class="e m1" x1="0" y1="5" x2="30" y2="5" /><line class="e m2" x1="0" y1="5" x2="30" y2="5" /></svg>Marriage</span>
        <span><svg><line class="e dot" x1="0" y1="5" x2="30" y2="5" /></svg>Descent or kinship, generations unknown</span>
        <span><svg><line class="e tutor" x1="0" y1="5" x2="30" y2="5" /></svg>Tutorship</span>
        <span><i>Italic</i>&nbsp;= female</span>
        <span><svg><line class="e create" x1="0" y1="5" x2="30" y2="5" /></svg>Creation</span>
        <span><i>from … / to …</i>&nbsp;= continues elsewhere; select to follow</span>
        <span><svg class="d"><path class="fate a" d="M6,0L7.7,4.3 12,6 7.7,7.7 6,12 4.3,7.7 0,6 4.3,4.3Z" /></svg>Alive after the War of the Ring</span>
        <span><svg class="d"><path class="fate d" d="M6,0L7.7,4.3 12,6 7.7,7.7 6,12 4.3,7.7 0,6 4.3,4.3Z" /></svg>Died during it</span>
        <span><svg class="d"><circle class="mk mk-barahir" cx="6" cy="6" r="4.5" /></svg>Ring of Barahir</span>
        <span><svg class="d"><circle class="mk mk-thror" cx="6" cy="6" r="4.5" /></svg>Ring of Thrór</span>
        <span><svg class="d"><circle class="mk mk-vilya" cx="6" cy="6" r="4.5" /></svg>Vilya</span>
        <span><svg class="d"><circle class="mk mk-nenya" cx="6" cy="6" r="4.5" /></svg>Nenya</span>
        <span><svg class="d"><circle class="mk mk-narya" cx="6" cy="6" r="4.5" /></svg>Narya</span>
        <span><svg class="d"><circle class="mk mk-one" cx="6" cy="6" r="4.5" /></svg>The One Ring</span>
        <span><svg class="d"><circle class="mk mk-nine" cx="6" cy="6" r="4.5" /></svg>One of the Nine</span>
        <span><svg class="d"><circle class="mk mk-helm" cx="6" cy="6" r="4.5" /></svg>Dragon-helm of Dor-lómin</span>
        <span><svg class="d"><circle class="sil sil-1" cx="6" cy="6" r="6" /></svg>Order of Silmaril possession (one colour per jewel)</span>
      </div></details>
      <TimelineBar />
    </div>
    <main id="stage" :class="{ 'has-card': !!T.cardView.value }">
      <TreeCanvas />
      <MiniMap />
      <div v-if="state.relFrom" id="hint">
        Now select a second person to compare with <strong>{{ relFromName }}</strong>
        <button type="button" @click="cancelRelate">Cancel</button>
      </div>
      <aside
        v-if="T.cardView.value"
        id="card"
        ref="card"
        aria-live="polite"
        :class="{ pin: T.cardView.value.kind === 'relation' || T.cardView.value.pinned, rel: T.cardView.value.kind === 'relation' }"
        :style="{ '--c': cardColour, left: cardPos.left + 'px', top: cardPos.top + 'px' }"
      >
        <RelationCard v-if="T.cardView.value.kind === 'relation'" :relation="T.cardView.value.relation" />
        <PersonCard v-else :node="T.cardView.value.node" :pinned="T.cardView.value.pinned" />
      </aside>
    </main>
    <footer class="bar" :class="{ open: aboutOpen }">
      <button type="button" class="about-btn" :aria-expanded="aboutOpen" @click="aboutOpen = !aboutOpen">About this chart</button>
      <span class="about-text">Every people on the original chart: Ainur, Elves, Dwarves, Men, Hobbits, Ents, Eagles and the servants of the Enemy.</span>
      <span class="about-text">Relationships follow the “Definitive Family Tree of the Tolkien Legendarium” (v7) by u/PotterGandalf117. Biographies summarise J.R.R. Tolkien's writings.</span>
    </footer>
  </div>
</template>

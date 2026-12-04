<script setup lang="ts">
// The page shell. Markup and ids follow the legacy page so its CSS applies unchanged.
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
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
  if (v.kind !== "person") { cardPos.value = { left: 12, top: 12 }; return; }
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
  if (v.kind === "collection") {
    T.setView(fitBox(bbox(v.collection.members.map((i) => tree.byId[i]!)), W, room, 1));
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

// ---------- header menus ----------
/** The people buttons, grouped. The group names are ours; the source chart already runs in this order. */
const PEOPLE_SECTIONS: [string, string[]][] = [
  ["Powers", ["valar", "maia", "evil"]],
  ["Elves", ["noldor", "vanyar", "teleri", "sindar", "nandor", "avari", "halfelven"]],
  ["Men", ["beor", "hador", "haladin", "easterling", "numenor", "arnor", "gondor", "rohan"]],
  ["Others", ["dwarf", "hobbit", "wild"]],
];
type Menu = "peoples" | "key" | "about";
const openMenu = ref<Menu | null>(null);
const toggleMenu = (m: Menu) => { openMenu.value = openMenu.value === m ? null : m; };
function pickGroup(g: string) {
  T.toggleGroup(g);
  openMenu.value = null;
}
function onDocDown(e: PointerEvent) { if (!(e.target as Element).closest?.(".menu")) openMenu.value = null; }
function onDocKey(e: KeyboardEvent) { if (e.key === "Escape") openMenu.value = null; }
onMounted(() => { document.addEventListener("pointerdown", onDocDown); document.addEventListener("keydown", onDocKey); });
onBeforeUnmount(() => { document.removeEventListener("pointerdown", onDocDown); document.removeEventListener("keydown", onDocKey); });


</script>

<template>
  <div class="app">
    <header class="bar top">
      <div class="brand">
        <!-- Logo: the tree drawn as a family-tree diagram. Presentation attributes only, so the page's CSP allows it. -->
        <svg class="mark" viewBox="0 0 200 200" aria-hidden="true">
          <g fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="round" stroke-linejoin="round">
            <path d="M100,172V46M40,100V124H160V100M22,82V100H58V82M142,82V100H178V82M76,64V84H124V64M100,172C92,172 84,176 76,186M100,172C108,172 116,176 124,186M100,172V188" />
          </g>
          <g class="mark-leaf">
            <path d="M0,-10L2.6,-2.6 10,0 2.6,2.6 0,10 -2.6,2.6 -10,0 -2.6,-2.6Z" transform="translate(22 70)" />
            <path d="M0,-10L2.6,-2.6 10,0 2.6,2.6 0,10 -2.6,2.6 -10,0 -2.6,-2.6Z" transform="translate(58 70)" />
            <path d="M0,-10L2.6,-2.6 10,0 2.6,2.6 0,10 -2.6,2.6 -10,0 -2.6,-2.6Z" transform="translate(142 70)" />
            <path d="M0,-10L2.6,-2.6 10,0 2.6,2.6 0,10 -2.6,2.6 -10,0 -2.6,-2.6Z" transform="translate(178 70)" />
            <path d="M0,-8L2.1,-2.1 8,0 2.1,2.1 0,8 -2.1,2.1 -8,0 -2.1,-2.1Z" transform="translate(76 52)" />
            <path d="M0,-8L2.1,-2.1 8,0 2.1,2.1 0,8 -2.1,2.1 -8,0 -2.1,-2.1Z" transform="translate(124 52)" />
          </g>
          <path class="mark-star" d="M0,-16L4,-4 16,0 4,4 0,16 -4,4 -16,0 -4,-4Z" transform="translate(100 28)" />
        </svg>
        <h1>Peoples of Middle-earth</h1>
      </div>
      <SearchBox />
      <nav class="menus" aria-label="Tree options">
        <div class="menu" :class="{ open: openMenu === 'peoples' }">
          <button
            id="peoples-btn"
            type="button"
            class="menu-btn"
            :class="{ active: !!state.groupFocus }"
            aria-haspopup="true"
            :aria-expanded="openMenu === 'peoples'"
            @click="toggleMenu('peoples')"
          >
            <template v-if="state.groupFocus">
              <i class="dot" :style="{ '--c': `var(--g-${state.groupFocus})` }" />{{ tree.groups.groups[state.groupFocus]![0] }}
            </template>
            <template v-else>Peoples</template>
            <span class="caret" aria-hidden="true">▾</span>
          </button>
          <button
            v-if="state.groupFocus"
            type="button"
            class="menu-clear"
            :aria-label="`Stop highlighting ${tree.groups.groups[state.groupFocus]![0]}`"
            @click="T.toggleGroup(state.groupFocus)"
          >
            ×
          </button>
          <div v-if="openMenu === 'peoples'" id="chips" class="menu-panel peoples" role="menu">
            <section v-for="[label, ids] in PEOPLE_SECTIONS" :key="label">
              <h3>{{ label }}</h3>
              <button
                v-for="g in ids"
                :key="g"
                type="button"
                class="chip"
                role="menuitemcheckbox"
                :aria-checked="state.groupFocus === g"
                :aria-pressed="state.groupFocus === g && !state.selected"
                :data-g="g"
                :title="tree.groups.groups[g]![1]"
                :style="{ '--c': `var(--g-${g})` }"
                @click="pickGroup(g)"
              >
                <i class="dot" />{{ tree.groups.groups[g]![0] }}
              </button>
            </section>
          </div>
        </div>
        <div class="menu" :class="{ open: openMenu === 'key' }">
          <button id="key-btn" type="button" class="menu-btn" aria-haspopup="true" :aria-expanded="openMenu === 'key'" @click="toggleMenu('key')">
            Key<span class="caret" aria-hidden="true">▾</span>
          </button>
          <div v-if="openMenu === 'key'" class="menu-panel keybox" role="dialog" aria-label="Key to lines and symbols">
            <div class="lines">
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
        <span class="sil-key"><svg class="d3" viewBox="0 0 40 14" aria-hidden="true"><circle class="sil sil-0" cx="7" cy="7" r="6.5" /><circle class="sil sil-1" cx="20" cy="7" r="6.5" /><circle class="sil sil-2" cx="33" cy="7" r="6.5" /></svg>The three Silmarils, one colour each. The number on a dot is the order of holding: Fëanor, who made them, is 1st.</span>
      </div>
          </div>
        </div>
        <button id="tbtn" type="button" class="menu-btn" :aria-pressed="state.timeOn" @click="toggleTime">Timeline</button>
        <ThemeToggle />
        <div class="menu" :class="{ open: openMenu === 'about' }">
          <button
            id="about-btn"
            type="button"
            class="menu-btn info"
            aria-label="About this chart"
            title="About this chart"
            aria-haspopup="true"
            :aria-expanded="openMenu === 'about'"
            @click="toggleMenu('about')"
          >
            i
          </button>
          <div v-if="openMenu === 'about'" class="menu-panel about" role="dialog" aria-label="About this chart">
            <h3>About this chart</h3>
            <p>From the Music of the Ainur to the Fourth Age. Hover a name for its story; select it to trace the bloodline.</p>
            <p>Every people on the original chart: Ainur, Elves, Dwarves, Men, Hobbits, Ents, Eagles and the servants of the Enemy.</p>
            <p>Relationships follow the <a href="https://www.reddit.com/r/lotr/comments/13mpqxm/the_definitive_family_tree_of_the_tolkien/" target="_blank" rel="noopener">“Definitive Family Tree of the Tolkien Legendarium”</a> (v7) by u/PotterGandalf117. Biographies summarise J.R.R. Tolkien's writings. Hobbit families were added using <a href="https://thainsbook.minastirith.cz/" target="_blank" rel="noopener">The Thain's Book</a>, originally at tuckborough.net.</p>
            <p>Spotted a mistake, or someone missing? <a href="https://github.com/ajbates93/tolkien-legendarium/issues/new/choose" target="_blank" rel="noopener">Suggest a correction on GitHub</a>. Where Tolkien's writings disagree, the published books come first.</p>
            <p>Made by Alex Bates. More at <a href="https://alexbates.dev" rel="author">alexbates.dev</a>.</p>
            <p>Visits are counted with Cloudflare Web Analytics, which does not use cookies.</p>
          </div>
        </div>
      </nav>
    </header>
    <div v-show="state.timeOn" class="bar timerow">
      <TimelineBar />
    </div>
    <main id="stage" :class="{ 'has-card': !!T.cardView.value }">
      <TreeCanvas />
      <div class="zoom on-tree">
        <button id="zin" type="button" aria-label="Zoom in" @click="T.zoomBy(1.3)">+</button>
        <button id="zout" type="button" aria-label="Zoom out" @click="T.zoomBy(1 / 1.3)">−</button>
        <button id="zfit" type="button" aria-label="Fit the whole tree" @click="T.fitAll()">Fit</button>
      </div>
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
        :class="{ pin: T.cardView.value.kind !== 'person' || T.cardView.value.pinned, rel: T.cardView.value.kind !== 'person' }"
        :style="{ '--c': cardColour, left: cardPos.left + 'px', top: cardPos.top + 'px' }"
      >
        <RelationCard v-if="T.cardView.value.kind === 'relation'" :relation="T.cardView.value.relation" />
        <CollectionCard v-else-if="T.cardView.value.kind === 'collection'" :collection="T.cardView.value.collection" />
        <PersonCard v-else :node="T.cardView.value.node" :pinned="T.cardView.value.pinned" />
      </aside>
    </main>
  </div>
</template>

<script setup lang="ts">
// Year slider, era shortcuts and the count of people alive at that year.
import { computed } from "vue";
import { useTree } from "../composables/useTree";
import { ABS, absLabel } from "../utils/dates";
import { TMAX, TMIN } from "../utils/timeline";

const T = useTree();
const { state } = T;
const ERAS: [string, string][] = [
  ["Y1400", "Trees"], ["F460", "First Age"], ["S1700", "Second Age"], ["T1640", "Third Age"], ["T3019", "War of the Ring"], ["Q30", "Fourth Age"],
];
const label = computed(() => (state.timeOn ? `${absLabel(state.year)} · ${T.shownCount.value} shown` : ""));
const onInput = (e: Event) => { state.year = +(e.target as HTMLInputElement).value; };
</script>

<template>
  <div id="timebar" class="timebar" :hidden="!state.timeOn">
    <input id="tl" type="range" step="1" aria-label="Year" :min="TMIN" :max="TMAX" :value="state.year" @input="onInput">
    <output id="tlab" for="tl">{{ label }}</output>
    <span class="eras">
      <button v-for="[t, name] in ERAS" :key="t" type="button" @click="state.year = ABS(t)">{{ name }}</button>
    </span>
  </div>
</template>

<script setup lang="ts">
// "How are they related": the headline, any further notes, and the route as a chain of people.
import { useTree } from "../composables/useTree";
import type { Part, Relation } from "../utils/relations";

defineProps<{ relation: Relation }>();
const T = useTree();
const name = (id: string) => T.tree.byId[id]!.name;
const isId = (p: Part): p is { id: string } => typeof p !== "string";
</script>

<template>
  <button class="x" type="button" aria-label="Close" @click="T.select(null)">×</button>
  <h2>{{ name(relation.a) }} and {{ name(relation.b) }}</h2>
  <p>
    <strong><template v-for="(p, i) in relation.headline" :key="i">{{ isId(p) ? name(p.id) : p }}</template></strong>
  </p>
  <p v-for="(para, i) in relation.more" :key="i">
    <template v-for="(p, j) in para" :key="j">
      <button v-if="isId(p)" type="button" data-go @click="T.select(p.id, true)">{{ name(p.id) }}</button>
      <template v-else>{{ p }}</template>
    </template>
  </p>
  <ol v-if="relation.chain.length" class="chain">
    <li v-for="(row, i) in relation.chain" :key="i">
      <span v-if="row.step">{{ row.step }}</span>
      <button type="button" @click="T.select(row.id, true)">{{ name(row.id) }}</button>
    </li>
  </ol>
  <p class="hint">Select any name to leave this comparison.</p>
</template>

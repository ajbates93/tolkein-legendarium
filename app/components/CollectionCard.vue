<script setup lang="ts">
// A collection's card: what it is, and its members as buttons.
import { useTree } from "../composables/useTree";
import type { Collection } from "../../shared/data";

defineProps<{ collection: Collection }>();
const T = useTree();
const node = (id: string) => T.tree.byId[id]!;
const people = (id: string) => T.tree.groups.groups[node(id).g]![0];
</script>

<template>
  <button class="x" type="button" aria-label="Close" @click="T.select(null)">×</button>
  <h2>{{ collection.name }}</h2>
  <p v-if="collection.aka" class="aka">{{ collection.aka }}</p>
  <div class="meta"><span>Collection</span><span class="tag">{{ collection.members.length }} on the tree</span></div>
  <p>{{ collection.description }}</p>
  <ol class="chain">
    <li v-for="id in collection.members" :key="id">
      <button type="button" @click="T.select(id, true)">{{ node(id).name }}</button>
      <span>{{ people(id) }}</span>
    </li>
  </ol>
  <p class="hint">Select a name to see that person.</p>
</template>

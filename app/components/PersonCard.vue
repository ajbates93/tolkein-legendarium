<script setup lang="ts">
// A person's or group's card: hover preview, or pinned with relatives as buttons and the comparison action.
import { computed } from "vue";
import { useTree } from "../composables/useTree";
import { cardInfo } from "../utils/card";
import { collectionsOf } from "../utils/collections";
import type { TreeNode } from "../utils/tree";

const props = defineProps<{ node: TreeNode; pinned: boolean }>();
const T = useTree();
const info = computed(() => cardInfo(T.tree, props.node));
const name = (id: string) => T.tree.byId[id]!.name;
const memberOf = computed(() => collectionsOf(T.collections, props.node.id));
</script>

<template>
  <button class="x" type="button" aria-label="Close" @click="T.select(null)">×</button>
  <h2>{{ info.name }}</h2>
  <p v-if="info.aka" class="aka">{{ info.aka }}</p>
  <div class="meta">
    <span v-for="(m, i) in info.meta" :key="i" :class="{ tag: i > 0 }">{{ m }}</span>
    <span v-if="info.silmaril" class="tag sil-tag">
      <i v-for="j in info.silmaril.jewels" :key="j" class="sil-dot" :class="`sil-${j}`" aria-hidden="true" />{{ info.silmaril.text }}
    </span>
    <button v-for="c in memberOf" :key="c.id" type="button" class="tag coll" :title="`Show ${c.name}`" @click="T.showCollection(c.id)">{{ c.name }}</button>
    <span v-if="info.fate" class="tag">{{ info.fate }}</span>
  </div>
  <p v-if="info.title"><strong>{{ info.title }}</strong></p>
  <p v-if="info.dates" class="dates">{{ info.dates }}</p>
  <p>{{ info.bio }}</p>
  <template v-if="node.kind === 'person'">
    <dl v-if="info.relatives.length">
      <template v-for="r in info.relatives" :key="r.label">
        <dt>{{ r.label }}</dt>
        <dd>
          <button v-for="id in r.ids" :key="id" type="button" @click="T.select(id, true)">{{ name(id) }}</button>
        </dd>
      </template>
    </dl>
    <p v-if="pinned" class="acts">
      <button type="button" @click="T.startRelate(node.id)">How is {{ info.name }} related to…?</button>
    </p>
    <p v-else class="hint">Select to trace ancestors and descendants.</p>
  </template>
</template>

<script setup lang="ts">
// Natural-language search: "How is Ecthelion related to Tata?", "Show me Lúthien".
// Only rendered when NUXT_PUBLIC_SEARCH_ENABLED is "true". The server turns the question into an intent;
// names are resolved here and the existing relationship finder does the rest.
import { onBeforeUnmount, onMounted, ref } from "vue";
import { useTree } from "../composables/useTree";
import { resolveName } from "../utils/resolve";
import type { TreePerson } from "../utils/tree";

interface Turnstile {
  render(el: HTMLElement, opts: Record<string, unknown>): string;
  execute(id: string): void;
  reset(id: string): void;
  remove(id: string): void;
}
declare global { interface Window { turnstile?: Turnstile } }
interface Intent { intent: "relate" | "find" | "unknown"; a: string | null; b: string | null }

const T = useTree();
const config = useRuntimeConfig();
const MAX = 200;
const TOKEN_TIMEOUT_MS = 120_000;
const question = ref("");
const busy = ref(false);
const message = ref("");
/** Waiting for the visitor to say which of several people they meant. */
const choice = ref<{ written: string; ids: string[]; pick: (id: string) => void } | null>(null);
const widgetEl = ref<HTMLDivElement | null>(null);
let widgetId: string | null = null;
let pendingToken: ((t: string | null) => void) | null = null;

const SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
function loadTurnstile(): Promise<Turnstile> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  return new Promise((resolve, reject) => {
    let s = document.querySelector<HTMLScriptElement>(`script[src="${SCRIPT}"]`);
    if (!s) {
      s = document.createElement("script");
      s.src = SCRIPT;
      s.async = true;
      document.head.appendChild(s);
    }
    s.addEventListener("load", () => (window.turnstile ? resolve(window.turnstile) : reject(new Error("turnstile"))));
    s.addEventListener("error", () => reject(new Error("turnstile")));
  });
}

/** A fresh single-use Turnstile token. The widget stays invisible unless Cloudflare needs the visitor to interact. */
async function getToken(): Promise<string | null> {
  const ts = await loadTurnstile();
  if (!widgetId) {
    widgetId = ts.render(widgetEl.value!, {
      sitekey: config.public.turnstileSiteKey,
      appearance: "interaction-only",
      execution: "execute",
      callback: (t: string) => { pendingToken?.(t); pendingToken = null; },
      "error-callback": () => { pendingToken?.(null); pendingToken = null; },
      "expired-callback": () => { if (widgetId) ts.reset(widgetId); },
      // Cloudflare wants the visitor to tick the box: say so instead of just "Asking…".
      "before-interactive-callback": () => { message.value = "Tick the box to confirm you’re human, and your question will go through."; },
      "after-interactive-callback": () => { message.value = ""; },
    });
  } else {
    ts.reset(widgetId);
  }
  return new Promise((resolve) => {
    // Give up if verification never completes, rather than leaving the button on "Asking…".
    const timer = setTimeout(() => { pendingToken = null; resolve(null); }, TOKEN_TIMEOUT_MS);
    pendingToken = (t) => { clearTimeout(timer); resolve(t); };
    ts.execute(widgetId!);
  });
}

const person = (id: string) => T.tree.byId[id] as TreePerson;

/** Resolve one written name; asks the visitor to choose when it is ambiguous. Null if nobody matches. */
function resolveOne(written: string): Promise<string | null> {
  const r = resolveName(T.tree.nodes, written);
  if (r.kind === "one") return Promise.resolve(r.id);
  if (r.kind === "none") {
    message.value = `No one called “${written}” is on the tree.`;
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    // Show the proper spelling when every candidate shares one name ("Which Boromir", not "Which boromir").
    const names = new Set(r.ids.map((id) => person(id).name));
    const label = names.size === 1 ? [...names][0]! : written;
    choice.value = { written: label, ids: r.ids, pick: (id) => { choice.value = null; resolve(id); } };
  });
}

async function ask() {
  const q = question.value.trim();
  if (!q || busy.value) return;
  message.value = "";
  choice.value = null;
  busy.value = true;
  let intent: Intent;
  try {
    const token = await getToken();
    if (!token) { message.value = "Could not verify this browser. Try again."; return; }
    intent = await $fetch<Intent>("/api/ask", { method: "POST", body: { question: q, token } });
  } catch (e) {
    const status = (e as { statusCode?: number }).statusCode;
    message.value = status === 429 ? "Too many questions right now. Try again shortly." : status === 403 ? "Could not verify this browser. Try again." : "Search is not available right now.";
    return;
  } finally {
    busy.value = false;
  }

  if (intent.intent === "unknown" || !intent.a) {
    message.value = "I can answer “How is Aragorn related to Elros?” or “Show me Lúthien”.";
    return;
  }
  const a = await resolveOne(intent.a);
  if (!a) return;
  if (intent.intent === "find") { T.select(a, true); return; }
  if (!intent.b) { T.select(a, true); return; }
  const b = await resolveOne(intent.b);
  if (!b) return;
  if (a === b) { message.value = "Those are the same person."; T.select(a, true); return; }
  T.showRelation(a, b);
}

function cancelChoice() { choice.value = null; }

onMounted(() => {
  // Warm the script so the first question is quick.
  void loadTurnstile().catch(() => {});
});
onBeforeUnmount(() => {
  if (widgetId && window.turnstile) window.turnstile.remove(widgetId);
});
</script>

<template>
  <form class="ask" role="search" @submit.prevent="ask">
    <input
      v-model="question"
      type="text"
      :maxlength="MAX"
      placeholder="Ask: how is Aragorn related to Elros?"
      aria-label="Ask a question about the tree"
      autocomplete="off"
    >
    <button type="submit" :disabled="busy || !question.trim()">{{ busy ? "Asking…" : "Ask" }}</button>
    <div ref="widgetEl" class="ask-widget" />
    <p v-if="message" class="ask-msg" role="status">{{ message }}</p>
    <div v-if="choice" class="ask-choice" role="dialog" aria-label="Choose a person">
      <p>Which {{ choice.written }} do you mean?</p>
      <ul>
        <li v-for="id in choice.ids" :key="id">
          <button type="button" @click="choice.pick(id)">{{ person(id).name }} <small>{{ person(id).title }}</small></button>
        </li>
      </ul>
      <button type="button" class="ask-cancel" @click="cancelChoice">Cancel</button>
    </div>
  </form>
</template>

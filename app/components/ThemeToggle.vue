<script setup lang="ts">
// Light or dark, chosen by the visitor. Until they choose, the site follows the device setting. The choice is kept
// in localStorage and applied by an inline script in the page head (nuxt.config.ts) before the first paint.
// Both icons are rendered and CSS shows the right one, so the server-rendered page and the browser always agree.
import { onMounted, ref } from "vue";

const KEY = "theme";
const label = ref("Switch between light and dark");

const current = (): "light" | "dark" => {
  const forced = document.documentElement.dataset.theme;
  if (forced === "light" || forced === "dark") return forced;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
};
const updateLabel = () => { label.value = current() === "dark" ? "Switch to light mode" : "Switch to dark mode"; };

function toggle() {
  const next = current() === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem(KEY, next); } catch { /* private mode: the choice lasts for this visit */ }
  updateLabel();
}

onMounted(() => {
  updateLabel();
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", updateLabel);
});
</script>

<template>
  <button id="theme-btn" type="button" class="menu-btn icon theme-btn" :aria-label="label" :title="label" @click="toggle">
    <!-- Sun: shown in dark mode, to switch to light. -->
    <svg class="sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.2" /><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6" /></svg>
    <!-- Moon: shown in light mode, to switch to dark. -->
    <svg class="moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.6A8.2 8.2 0 0 1 9.4 4a8.2 8.2 0 1 0 10.6 10.6Z" /></svg>
  </button>
</template>

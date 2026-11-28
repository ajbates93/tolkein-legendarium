import { defineConfig } from "vitest/config";

// Unit tests cover the pure functions in app/utils and the data in data/. They need no Nuxt runtime.
export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
  },
});

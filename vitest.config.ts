import { defineConfig } from "vitest/config";

/**
 * Standalone Vitest config (separate from vite.config.ts, which loads the
 * Cloudflare Vite plugin that Vitest's Node runner does not support).
 */
export default defineConfig({
  test: {
    environment: "node",
    include: ["app/**/*.test.ts"],
  },
});

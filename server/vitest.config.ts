import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    // Pure-logic unit tests don't need a DB; keep them fast and isolated.
    globals: true,
  },
});

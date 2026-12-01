import { defineConfig } from "vitest/config";

// Keep mutation runs independent of the Workers pool and browser setup.
export default defineConfig({
  test: {
    environment: "node",
    include: ["src/domain/**/*.test.ts"],
    restoreMocks: true,
    clearMocks: true,
  },
});

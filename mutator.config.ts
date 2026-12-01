export default {
  vitestConfig: "vitest.config.ts",
  include: ["src/**/*.{ts,tsx}", "db/**/*.ts"],
  exclude: ["**/*.test.{ts,tsx}", "**/fixtures/**", "src/web/test/**", "src/web/test-fixtures.ts"],
  concurrency: 2,
  maxWorkers: 2,
  reporters: ["text", "json", "html"],
};

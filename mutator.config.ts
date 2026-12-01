export default {
  vitestConfig: "vitest.mutation.config.ts",
  include: ["src/domain/**/*.ts"],
  exclude: ["**/*.test.ts", "**/fixtures/**"],
  concurrency: 2,
  reporters: ["text", "json", "html"],
};

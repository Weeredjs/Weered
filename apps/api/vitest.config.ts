import { defineConfig } from "vitest/config";

// Base config for the API unit suite + coverage. Integration tests keep their
// own config (test/integration/vitest.config.ts) since they serialize on the
// shared weered_test DB. Coverage is emitted as lcov for SonarCloud.
export default defineConfig({
  test: {
    include: ["test/unit/**/*.test.ts"],
    // Several tests read the whole source tree. On a busy PC that alone passed
    // the default five seconds, and a good push was turned away for it.
    testTimeout: 30_000,
    hookTimeout: 30_000,
    coverage: {
      provider: "v8",
      reporter: ["text-summary", "lcov"],
      reportsDirectory: "./coverage/unit",
      include: ["src/**/*.ts"],
      exclude: ["src/**/*.d.ts", "src/types/**"],
    },
  },
});

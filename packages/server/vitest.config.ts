import { resolve } from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": resolve("src") } },
  test: {
    name: "server",
    environment: "node",
    include: ["src/**/*.test.ts"],
    setupFiles: ["src/test/setup.ts"],
    globals: true,
    pool: "forks",
    maxWorkers: 1,
    isolate: false,
    env: { NODE_ENV: "test" },
  },
});

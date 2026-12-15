import path from "node:path";
import { defineConfig } from "vite";

/** Bundles the server into one ESM file. Dependencies stay external and
 * are installed next to it, as libsql ships native code. */
export default defineConfig({
  resolve: { alias: { "@": path.resolve("src/") } },
  build: {
    ssr: path.resolve("src/main.ts"),
    outDir: path.resolve("dist"),
    target: "node22",
    emptyOutDir: true,
    rolldownOptions: {
      output: { entryFileNames: "server.js" },
    },
  },
});

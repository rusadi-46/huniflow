import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const file = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      "@": file("./src"),
      // "server-only" melempar error di luar bundler Next.js; di test diganti modul kosong.
      "server-only": file("./tests/empty.ts"),
    },
  },
});

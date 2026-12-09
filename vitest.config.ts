import { defineConfig } from "vitest/config";
import path from "path";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  test: {
    environment: "node",
    // Deno tests (run with `deno test`), not Vitest ones.
    exclude: ["**/node_modules/**", "supabase/functions/**/*.test.ts"],
  },
});

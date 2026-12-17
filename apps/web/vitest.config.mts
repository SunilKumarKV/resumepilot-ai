import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "jsdom",
    include: ["tests/**/*.test.tsx"],
    coverage: {
      reporter: ["text", "html"],
      include: ["src/components/ui/**", "src/components/theme-toggle.tsx", "src/components/command-palette-panel.tsx", "src/app/compare/workspace/workspace.tsx"],
    },
  },
});

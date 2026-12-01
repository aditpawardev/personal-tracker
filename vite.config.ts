/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// base "./" + HashRouter => works on GitHub Pages whatever the repository is called.
export default defineConfig({
  base: "./",
  plugins: [react()],
  test: {
    environment: "node", // component tests opt in with `// @vitest-environment jsdom`
    include: ["src/**/*.test.ts", "src/**/*.test.tsx", "tests/**/*.test.ts"],
  },
});

import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig({
  root: path.resolve(__dirname, "desktop"),
  plugins: [react()],
  build: {
    outDir: path.resolve(__dirname, "../desktop/renderer-dist"),
    emptyOutDir: true,
  },
});

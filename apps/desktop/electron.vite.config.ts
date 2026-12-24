import react from "@vitejs/plugin-react";
import { defineConfig } from "electron-vite";
import type { Plugin } from "vite";

const POLICY = [
  "default-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: https: noesis-asset:",
  "font-src 'self' data:",
].join("; ");

/** Only in builds: the dev server needs inline scripts for hot reload. */
const contentSecurityPolicy: Plugin = {
  name: "content-security-policy",
  apply: "build",
  transformIndexHtml: () => [
    {
      tag: "meta",
      attrs: { "http-equiv": "Content-Security-Policy", content: POLICY },
      injectTo: "head-prepend",
    },
  ],
};

export default defineConfig({
  main: { build: { outDir: "dist/main" } },
  preload: {
    build: {
      outDir: "dist/preload",
      // A sandboxed preload script has to be CommonJS.
      rollupOptions: { output: { format: "cjs", entryFileNames: "[name].cjs" } },
    },
  },
  renderer: {
    plugins: [react(), contentSecurityPolicy],
    build: { outDir: "dist/renderer" },
  },
});

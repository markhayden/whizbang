// The build of the new playground interface (plan mU, task B1b; ADR 0043). Hashed names for
// every asset the build makes, so a browser never keeps an old one (findings O1-35, O1-67),
// and an unhashed index.html, which the host serves at `/`; no source maps. The fonts under
// public/ keep their names. `ui-next/dist` is the production build; the mode `gallery`
// (`scripts/ui.sh build next --gallery`) is the build the screenshot cases use, the only one
// that may hold the gallery (`__GALLERY__`).
import { defineConfig } from "vitest/config";
import preact from "@preact/preset-vite";

export default defineConfig(({ mode }) => ({
  plugins: [preact({ devToolsEnabled: false, prefreshEnabled: false })],
  base: "/",
  publicDir: "public",
  define: { __GALLERY__: JSON.stringify(mode === "gallery") },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    sourcemap: false,
    modulePreload: { polyfill: false },
    assetsInlineLimit: 0,
    reportCompressedSize: false,
    rollupOptions: {
      output: {
        entryFileNames: "assets/[name]-[hash].js",
        chunkFileNames: "assets/[name]-[hash].js",
        assetFileNames: "assets/[name]-[hash][extname]",
      },
    },
  },
  test: {
    // Logic in Node; a test of a component says `// @vitest-environment happy-dom` at its top.
    environment: "node",
    include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
    css: false,
    testTimeout: 5000,
    pool: "forks",
    maxWorkers: 2,
    reporters: ["default"],
  },
}));

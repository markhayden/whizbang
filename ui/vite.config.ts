// The build of the playground's interface (plan mU, tasks B1b and S; ADR 0043). Hashed names
// for every asset the build makes, so a browser never keeps an old one (findings O1-35,
// O1-67), and an unhashed index.html, which the host serves at `/` and never lets a browser
// keep; no source maps. The files under public/ keep their names. `ui/dist` is the production
// build, committed and embedded in the binary (crates/whizbang-serve/src/play/assets.rs, which
// `scripts/ui.sh build` writes); the mode `gallery` (`scripts/ui.sh build --gallery`) is the
// build the screenshot cases use, the only one that may hold the gallery (`__GALLERY__`).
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

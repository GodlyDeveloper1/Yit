import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { nodePolyfills } from "vite-plugin-node-polyfills";
import wasm from "vite-plugin-wasm";

export default defineConfig({
  plugins: [react(), wasm(), nodePolyfills({ globals: { Buffer: true, global: true, process: true } })],
  resolve: { dedupe: ["@meshsdk/core", "@contracts-library/meshjs", "@noble/hashes"] },
  optimizeDeps: { esbuildOptions: { target: "es2022" } },
  build: { target: "es2022", chunkSizeWarningLimit: 6000, commonjsOptions: { strictRequires: true, transformMixedEsModules: true } },
});

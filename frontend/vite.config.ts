import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { nodePolyfills } from "vite-plugin-node-polyfills";
import wasm from "vite-plugin-wasm";

// Koios is reached through the dev/preview server (same origin), so the
// browser never makes a cross-origin call. An empty bearer header is dropped.
const koiosProxy = {
  "/koios": {
    target: "https://preprod.koios.rest",
    changeOrigin: true,
    rewrite: (p: string) => p.replace(/^\/koios/, ""),
    configure: (proxy: { on: (e: string, f: (req: { getHeader: (h: string) => unknown; removeHeader: (h: string) => void }) => void) => void }) => {
      proxy.on("proxyReq", (req) => {
        const auth = String(req.getHeader("authorization") ?? "");
        if (!auth || /Bearer\s*(undefined)?$/.test(auth)) req.removeHeader("authorization");
      });
    },
  },
};

export default defineConfig({
  server: { proxy: koiosProxy },
  preview: { proxy: koiosProxy },
  plugins: [react(), wasm(), nodePolyfills({ globals: { Buffer: true, global: true, process: true } })],
  resolve: { dedupe: ["@meshsdk/core", "@contracts-library/meshjs", "@noble/hashes"] },
  optimizeDeps: { esbuildOptions: { target: "es2022" } },
  build: { target: "es2022", chunkSizeWarningLimit: 6000, commonjsOptions: { strictRequires: true, transformMixedEsModules: true } },
});

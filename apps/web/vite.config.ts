import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

const webRoot = fileURLToPath(new URL(".", import.meta.url));
const apiProxyTarget =
  process.env.TWIGGY_API_PROXY_TARGET || "http://127.0.0.1:4000";

export default defineConfig({
  root: webRoot,
  plugins: [react()],
  server: {
    host: "0.0.0.0",
    port: 5173,
    strictPort: true,
    proxy: {
      "/api": {
        target: apiProxyTarget,
        changeOrigin: true
      },
      "/health": {
        target: apiProxyTarget,
        changeOrigin: true
      }
    }
  },
  build: {
    outDir: resolve(webRoot, "../../dist/web"),
    emptyOutDir: true
  }
});

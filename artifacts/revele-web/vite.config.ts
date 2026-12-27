import { defineConfig } from "vite";
import path from "node:path";

const port = Number(process.env.PORT || 3000);
export default defineConfig({
  base: process.env.BASE_PATH ?? "/",
  root: import.meta.dirname,
  build: {
    outDir: path.resolve(import.meta.dirname, "dist/public"),
    emptyOutDir: true,
    sourcemap: false,
  },
  server: {
    port,
    strictPort: true,
    host: "127.0.0.1",
    fs: { strict: true, allow: [import.meta.dirname] },
    cors: false,
  },
  preview: { port, host: "127.0.0.1", cors: false },
});

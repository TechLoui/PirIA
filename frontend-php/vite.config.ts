import { defineConfig } from "vite";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";

export default defineConfig({
  publicDir: "public",
  plugins: [tailwindcss()],
  resolve: { alias: { "@": fileURLToPath(new URL(".", import.meta.url)) } },
  build: {
    outDir: "public/piria/assets/orbit",
    copyPublicDir: false,
    emptyOutDir: false,
    rollupOptions: {
      input: "orbit.ts",
      output: { entryFileNames: "hero.js", assetFileNames: "hero.[ext]" }
    }
  }
});

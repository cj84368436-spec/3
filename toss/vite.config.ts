import { defineConfig } from "vite";
import ait from "@apps-in-toss/devtools/unplugin";
export default defineConfig(({ command }) => ({
  base: "./",
  plugins: command === "serve" ? [ait.vite()] : [],
  resolve: { dedupe: ["react", "react-dom"] },
  server: {
    fs: { allow: [".", "../assets", "../Icons.tsx", "../recovery.ts"] },
  },
  build: { target: "es2020" },
  // Bundle the original font license with the client.
  publicDir: "public",
}));

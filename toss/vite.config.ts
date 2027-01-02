// @ts-expect-error Plain JS shared with the artifact validator.
import {validateProfile,qrProfile} from "./tests/profile.mjs";
import { defineConfig, loadEnv } from "vite";
import { readFileSync } from "node:fs";
import ait from "@apps-in-toss/devtools/unplugin";
export default defineConfig(({ command, mode }) => {
  const vars = loadEnv(mode, process.cwd(), "VITE_");
  if ((validateProfile(vars) || qrProfile(vars)) && command!=="build") throw Error("Connected profiles are build-only");
  return ({
  base: "./",
  // Discover the injected DevTools panel before navigation to avoid a mid-test reload.
  optimizeDeps: { include: ["@apps-in-toss/devtools/panel", "@apps-in-toss/devtools/mock"] },
  // Shared recovery.ts must compile with the web config even without Expo installed.
  esbuild: { tsconfigRaw: readFileSync(new URL("./tsconfig.json", import.meta.url), "utf8") },
  plugins: command === "serve" ? [ait.vite()] : [],
  resolve: { dedupe: ["react", "react-dom"] },
  server: {
    fs: { allow: [".", "../assets", "../Icons.tsx", "../recovery.ts"] },
  },
  build: { target: "es2020" },
  // Bundle the original font license with the client.
  publicDir: "public",
});});

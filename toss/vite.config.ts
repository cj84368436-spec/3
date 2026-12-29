// @ts-expect-error Plain JS shared with the artifact validator.
import {validateProfile} from "./tests/profile.mjs";
import { defineConfig, loadEnv } from "vite";
import ait from "@apps-in-toss/devtools/unplugin";
export default defineConfig(({ command, mode }) => {
  const vars = loadEnv(mode, process.cwd(), "VITE_");
  if (validateProfile(vars) && command!=="build") throw Error("Release is build-only");
  return ({
  base: "./",
  plugins: command === "serve" ? [ait.vite()] : [],
  resolve: { dedupe: ["react", "react-dom"] },
  server: {
    fs: { allow: [".", "../assets", "../Icons.tsx", "../recovery.ts"] },
  },
  build: { target: "es2020" },
  // Bundle the original font license with the client.
  publicDir: "public",
});});

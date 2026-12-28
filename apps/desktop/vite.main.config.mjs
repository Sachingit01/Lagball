import { defineConfig } from "vite";
import { EXTERNAL } from "./externals.mjs";

export default defineConfig({ build: { rollupOptions: { external: EXTERNAL } } });

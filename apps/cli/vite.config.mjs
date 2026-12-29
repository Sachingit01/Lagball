import { defineConfig } from "vite";
import { EXTERNAL } from "../desktop/externals.mjs";

export default defineConfig({
  ssr: { noExternal: true, external: EXTERNAL },
  build: {
    ssr: "src/main.ts",
    target: "node24",
    rollupOptions: { output: { entryFileNames: "lagball.mjs", codeSplitting: false, banner: "#!/usr/bin/env node" } },
  },
});

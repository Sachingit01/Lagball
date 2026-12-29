import { defineConfig, devices } from "@playwright/test";

const PORT = 4320;

export default defineConfig({
  testDir: "e2e",
  forbidOnly: Boolean(process.env.CI),
  use: { ...devices["Desktop Chrome"], baseURL: `http://localhost:${PORT}` },
  webServer: {
    command: `node node_modules/next/dist/bin/next start -p ${PORT}`,
    url: `http://localhost:${PORT}/robots.txt`,
    timeout: 30_000,
    env: { NODE_OPTIONS: "--import ./e2e/offline.mjs" },
  },
});

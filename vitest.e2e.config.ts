// Needs a packaged app first: pnpm package
import { defineConfig } from "vitest/config";

export default defineConfig({ test: { include: ["tests/**/*.e2e.ts"], testTimeout: 120_000, hookTimeout: 60_000 } });

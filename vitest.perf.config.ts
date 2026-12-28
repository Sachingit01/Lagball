// Measurements, not pass/fail targets. Inputs are generated stress data.
import { defineConfig } from "vitest/config";

export default defineConfig({ test: { include: ["tests/**/*.perf.ts"], testTimeout: 600_000, fileParallelism: false } });

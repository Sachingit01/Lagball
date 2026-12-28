// Recording configuration and the session manifest (Phase 03).
import { z } from "zod";

export const DEVICES = {
  desktop: { label: "Desktop 1366x768", width: 1366, height: 768, dpr: 1, mobile: false },
  laptop: { label: "Laptop 1920x1080", width: 1920, height: 1080, dpr: 1, mobile: false },
  mobile: { label: "Mobile 412x915 (emulated)", width: 412, height: 915, dpr: 2.625, mobile: true },
  tablet: { label: "Tablet 820x1180 (emulated)", width: 820, height: 1180, dpr: 2, mobile: true },
} as const;
export type DeviceId = keyof typeof DEVICES;

/** latencyMs is added per request; throughput in bytes per second. */
export const NETWORKS = {
  none: { label: "No throttling", offline: false, latencyMs: 0, down: -1, up: -1 },
  fast4g: { label: "Fast 4G", offline: false, latencyMs: 60, down: 1_125_000, up: 562_500 },
  slow4g: { label: "Slow 4G", offline: false, latencyMs: 150, down: 200_000, up: 93_750 },
  slow3g: { label: "Slow 3G", offline: false, latencyMs: 400, down: 50_000, up: 50_000 },
  offline: { label: "Offline", offline: true, latencyMs: 0, down: 0, up: 0 },
} as const;
export type NetworkId = keyof typeof NETWORKS;

const keys = <T extends object>(object: T) => Object.keys(object) as [keyof T & string, ...(keyof T & string)[]];

export const CaptureConfig = z.strictObject({
  device: z.enum(keys(DEVICES)),
  orientation: z.enum(["portrait", "landscape"]).optional(),
  network: z.enum(keys(NETWORKS)),
  cpuSlowdown: z.number().min(1).max(20),
  /** cold: empty cache. warm: the URL is loaded once before recording starts. */
  cache: z.enum(["cold", "warm"]),
  serviceWorkers: z.enum(["allow", "block"]),
  /** Heavy collectors are exclusive: one mode per recording. */
  mode: z.enum(["lightweight", "trace", "cpu", "rendering", "memory", "coverage"]),
  headless: z.boolean(),
  /** Keep cookies and storage in a per-project profile, for manual logins. */
  persistProfile: z.boolean(),
  locale: z.string().regex(/^[a-z]{2,3}(-[A-Z]{2})?$/),
  timezone: z.string().regex(/^[A-Za-z_]+(\/[A-Za-z0-9_+-]+)*$/),
  maxDurationSec: z.number().int().min(3).max(600),
  // Added after the first release: the defaults keep older manifests readable.
  /** Opt-in: images of the page may show private content. */
  screenshots: z.boolean().default(false),
  /** Opt-in: keeps script and stylesheet text with coverage, for the source viewer and source maps. */
  captureSource: z.boolean().default(false),
  /** URL patterns (with *) that the browser refuses to load, for controlled experiments. */
  blockUrls: z.array(z.string().trim().min(1).max(500)).max(20).default([]),
});
export type CaptureConfig = z.infer<typeof CaptureConfig>;

export const DEFAULT_CAPTURE: CaptureConfig = {
  device: "desktop",
  network: "none",
  cpuSlowdown: 1,
  cache: "cold",
  serviceWorkers: "allow",
  mode: "lightweight",
  headless: false,
  persistProfile: false,
  locale: "en-US",
  timezone: "UTC",
  maxDurationSec: 60,
  screenshots: false,
  captureSource: false,
  blockUrls: [],
};

export const Target = z.object({ kind: z.enum(["page", "frame", "worker"]), url: z.string() });
export type Target = z.infer<typeof Target>;

export const Manifest = z.object({
  url: z.string(),
  config: CaptureConfig,
  browser: z.object({ product: z.string(), version: z.string() }),
  host: z.object({ os: z.string(), cpu: z.string(), cores: z.number(), memoryGiB: z.number() }),
  targets: z.array(Target),
  /** Set when anything was lost or a step failed. */
  partial: z.array(z.string()),
  stopReason: z.enum(["user", "duration", "cancelled", "browser-closed", "crash", "error", "shutdown", "scenario"]),
  durationMs: z.number(),
  /** Wall clock at the recording start. Missing in recordings made before exports existed. */
  startedAt: z.iso.datetime().optional(),
});
export type Manifest = z.infer<typeof Manifest>;

export const BrowserCapabilities = z.object({
  available: z.boolean(),
  product: z.string(),
  version: z.string(),
  executablePath: z.string().nullable(),
  error: z.string().nullable(),
});
export type BrowserCapabilities = z.infer<typeof BrowserCapabilities>;

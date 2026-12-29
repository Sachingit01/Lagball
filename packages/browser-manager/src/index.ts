// Owns one sandboxed browser per recording: launch, emulation, target registry and teardown.
import {
  type BrowserCapabilities,
  type CaptureConfig,
  DEVICES,
  LagballError,
  NETWORKS,
  redactUrl,
  type Target,
  type Viewport,
} from "@lagball/contracts";
import { type BrowserContext, type BrowserContextOptions, type CDPSession, chromium, type Page } from "playwright";

export interface LaunchOptions {
  readonly config: CaptureConfig;
  /** Directory of the per-project persistent profile, used when config.persistProfile is set. */
  readonly profileDir: string;
}

export interface ManagedBrowser {
  readonly context: BrowserContext;
  readonly page: Page;
  readonly cdp: CDPSession;
  readonly product: string;
  readonly version: string;
  /** Resolves when the page or browser goes away by itself. */
  readonly gone: Promise<"browser-closed" | "crash">;
  targets(): Target[];
  applyThrottling(): Promise<void>;
  close(): Promise<void>;
}

// The installed Google Chrome stable. Playwright creates a fresh profile, never the personal one.
const CHANNEL = "chrome";
/** Playwright would end the process on these signals. Lagball has to save the recording first. */
const OWN_SIGNALS = { handleSIGINT: false, handleSIGTERM: false, handleSIGHUP: false };

export async function detectBrowser(): Promise<BrowserCapabilities> {
  try {
    const browser = await chromium.launch({ ...OWN_SIGNALS, channel: CHANNEL, chromiumSandbox: true, headless: true });
    const version = browser.version();
    await browser.close();
    return { available: true, product: "Google Chrome", version, executablePath: null, error: null };
  } catch (error) {
    const message = error instanceof Error ? error.message.split("\n")[0] : String(error);
    return { available: false, product: "Google Chrome", version: "", executablePath: null, error: message ?? "" };
  }
}

function contextOptions(config: CaptureConfig): BrowserContextOptions {
  const device = DEVICES[config.device];
  const landscape = config.orientation ? config.orientation === "landscape" : device.width > device.height;
  const [long, short] = [Math.max(device.width, device.height), Math.min(device.width, device.height)];
  return {
    viewport: landscape ? { width: long, height: short } : { width: short, height: long },
    deviceScaleFactor: device.dpr,
    isMobile: device.mobile,
    hasTouch: device.mobile,
    locale: config.locale,
    timezoneId: config.timezone,
    serviceWorkers: config.serviceWorkers,
  };
}

/** Keeps the real Chrome version; only the platform part becomes mobile. */
const mobileUserAgent = (userAgent: string) =>
  userAgent.replace(/\([^)]*\)/, "(Linux; Android 10; K)").replace("Safari/", "Mobile Safari/");

/** Applied to the page target only; OOPIFs and workers are not throttled. Can be repeated to change the values. */
export async function throttle(
  cdp: CDPSession,
  { network, cpuSlowdown, blockUrls }: Pick<CaptureConfig, "network" | "cpuSlowdown" | "blockUrls">,
  replace = false,
): Promise<void> {
  const { latencyMs, down, up, offline } = NETWORKS[network];
  const conditions = { latency: latencyMs, downloadThroughput: down, uploadThroughput: up, offline };
  await cdp.send("Network.enable");
  if (network !== "none" || replace) {
    await cdp.send("Network.emulateNetworkConditionsByRule", {
      matchedNetworkConditions: network === "none" ? [] : [{ urlPattern: "", ...conditions }],
    });
    await cdp.send("Network.overrideNetworkState", conditions);
  }
  if (blockUrls.length) await cdp.send("Network.setBlockedURLs", { urls: blockUrls });
  if (cpuSlowdown > 1 || replace) await cdp.send("Emulation.setCPUThrottlingRate", { rate: cpuSlowdown });
}

/** Changes the emulated device of a page that is already open. A reload lets the page adapt fully. */
export async function emulateDevice(
  cdp: CDPSession,
  id: CaptureConfig["device"],
  size: Viewport | null = null,
): Promise<void> {
  const { dpr, mobile } = DEVICES[id];
  const { width, height } = size ?? DEVICES[id];
  const { userAgent } = await cdp.send("Browser.getVersion");
  await cdp.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: dpr, mobile });
  await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: mobile, maxTouchPoints: mobile ? 5 : 1 });
  await cdp.send("Emulation.setUserAgentOverride", { userAgent: mobile ? mobileUserAgent(userAgent) : userAgent });
}

export async function launchBrowser({ config, profileDir }: LaunchOptions): Promise<ManagedBrowser> {
  const launch = { ...OWN_SIGNALS, channel: CHANNEL, chromiumSandbox: true, headless: config.headless };
  let context: BrowserContext;
  try {
    if (config.persistProfile) {
      context = await chromium.launchPersistentContext(profileDir, { ...launch, ...contextOptions(config) });
    } else {
      context = await (await chromium.launch(launch)).newContext(contextOptions(config));
    }
  } catch (error) {
    throw new LagballError("browser", `Could not launch Chrome: ${(error as Error).message.split("\n")[0]}`);
  }

  const close = async () => {
    const browser = context.browser();
    try {
      await context.close();
    } catch (error) {
      // A browser that already died has nothing left to close.
      if (!(error as Error).message.includes("has been closed")) throw error;
    }
    await browser?.close();
  };

  try {
    const page = context.pages()[0] ?? (await context.newPage());
    const cdp = await context.newCDPSession(page);
    const { product, userAgent } = await cdp.send("Browser.getVersion");
    if (DEVICES[config.device].mobile) {
      await cdp.send("Emulation.setUserAgentOverride", { userAgent: mobileUserAgent(userAgent) });
    }
    await cdp.send("Performance.enable");

    const seen = new Map<string, Target>();
    const track = (kind: Target["kind"], url: string) => {
      const safe = redactUrl(url);
      if (safe && safe !== "about:blank") seen.set(`${kind} ${safe}`, { kind, url: safe });
    };
    context.on("page", (opened) => track("page", opened.url()));
    page.on("framenavigated", (frame) => track(frame === page.mainFrame() ? "page" : "frame", frame.url()));
    page.on("worker", (worker) => track("worker", worker.url()));

    const gone = new Promise<"browser-closed" | "crash">((resolve) => {
      page.once("crash", () => resolve("crash"));
      page.once("close", () => resolve("browser-closed"));
      context.once("close", () => resolve("browser-closed"));
    });

    return {
      context,
      page,
      cdp,
      product: product.split("/")[0] ?? product,
      version: product.split("/")[1] ?? "",
      gone,
      targets: () => [...seen.values()],
      applyThrottling: () => throttle(cdp, config),
      close,
    };
  } catch (error) {
    await close();
    throw error;
  }
}

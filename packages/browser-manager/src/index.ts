// Owns one sandboxed browser per recording: launch, emulation, target registry and teardown.
import {
  type BrowserCapabilities,
  type CaptureConfig,
  DEVICES,
  NETWORKS,
  PulseError,
  redactUrl,
  type Target,
} from "@pulse/contracts";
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
/** Playwright would end the process on these signals. PULSE has to save the recording first. */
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
    throw new PulseError("browser", `Could not launch Chrome: ${(error as Error).message.split("\n")[0]}`);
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
      // Keep the real Chrome version; only the platform part becomes mobile.
      await cdp.send("Emulation.setUserAgentOverride", {
        userAgent: userAgent.replace(/\([^)]*\)/, "(Linux; Android 10; K)").replace("Safari/", "Mobile Safari/"),
      });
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
      // Applied to the page target only; OOPIFs and workers are not throttled.
      async applyThrottling() {
        const network = NETWORKS[config.network];
        await cdp.send("Network.enable");
        if (config.network !== "none") {
          const conditions = {
            latency: network.latencyMs,
            downloadThroughput: network.down,
            uploadThroughput: network.up,
          };
          await cdp.send("Network.emulateNetworkConditionsByRule", {
            matchedNetworkConditions: [{ urlPattern: "", ...conditions, offline: network.offline }],
          });
          await cdp.send("Network.overrideNetworkState", { ...conditions, offline: network.offline });
        }
        if (config.blockUrls.length) await cdp.send("Network.setBlockedURLs", { urls: config.blockUrls });
        if (config.cpuSlowdown > 1) await cdp.send("Emulation.setCPUThrottlingRate", { rate: config.cpuSlowdown });
      },
      close,
    };
  } catch (error) {
    await close();
    throw error;
  }
}

// The journey recorder: a visible browser whose clicks and typing become draft steps. Nothing is measured.
import { captureJourney } from "@lagball/automation";
import { launchBrowser, type ManagedBrowser } from "@lagball/browser-manager";
import { DEFAULT_CAPTURE, LagballError, type Step } from "@lagball/contracts";

export function createJourneyCapture(profilesDir: string) {
  let active: { browser: ManagedBrowser; finish: () => Promise<{ steps: Step[]; notes: string[] }> } | undefined;
  let starting = false;
  return {
    get isBusy(): boolean {
      return starting || active !== undefined;
    },
    async start(url: string): Promise<void> {
      if (this.isBusy) throw new LagballError("conflict", "A journey is already being recorded");
      starting = true;
      try {
        const browser = await launchBrowser({ config: DEFAULT_CAPTURE, profileDir: profilesDir });
        try {
          const { pathname, search } = new URL(url);
          const capture = await captureJourney(browser.context, `${pathname}${search}`);
          await browser.page.goto(url, { waitUntil: "commit", timeout: 30_000 });
          active = { browser, finish: () => capture.finish() };
        } catch (error) {
          await browser.close();
          throw new LagballError("browser", `Could not open the page: ${(error as Error).message.split("\n")[0]}`);
        }
      } finally {
        starting = false;
      }
    },
    /** Also works after the user closed the window: the steps are kept here, not in the page. */
    async stop(): Promise<{ steps: Step[]; notes: string[] }> {
      if (!active) throw new LagballError("conflict", "No journey is being recorded");
      const { browser, finish } = active;
      active = undefined;
      try {
        return await finish();
      } finally {
        await browser.close();
      }
    },
    async shutdown(): Promise<void> {
      if (active) await this.stop();
    },
  };
}

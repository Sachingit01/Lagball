import { LagballError } from "@lagball/contracts";
import { chromium } from "playwright";

/** Prints the trusted report template with scripts and network off. */
export async function renderPdf(html: string): Promise<Buffer> {
  const browser = await chromium
    .launch({
      channel: "chrome",
      chromiumSandbox: true,
      headless: true,
      handleSIGINT: false,
      handleSIGTERM: false,
      handleSIGHUP: false,
    })
    .catch((error: Error) => {
      throw new LagballError("browser", `Could not launch Chrome to print the report: ${error.message.split("\n")[0]}`);
    });
  try {
    const context = await browser.newContext({ javaScriptEnabled: false, offline: true });
    const page = await context.newPage();
    await page.setContent(html, { waitUntil: "load", timeout: 30_000 });
    return await page.pdf({
      format: "A4",
      printBackground: true,
      tagged: true,
      margin: { top: "14mm", bottom: "14mm", left: "12mm", right: "12mm" },
    });
  } finally {
    await browser.close();
  }
}

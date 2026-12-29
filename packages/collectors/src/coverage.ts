// JavaScript block coverage and CSS rule usage for the scripts and sheets alive when the recording stops.
import { covered, executedRanges, type Range, union } from "@lagball/analysis";
import { type CoverageEntry, type CoverageView, redactUrl } from "@lagball/contracts";
import type { CDPSession } from "playwright";
import type { HeavyCollector } from "./heavy.ts";

const MAX_SOURCE_UNITS = 100_000_000;

const LIMITATIONS = [
  "Code that did not run in this recording may run elsewhere. This is no proof that it can be deleted.",
  "Sizes are UTF-16 code units of the source text, not transferred bytes.",
  "Only the last document is covered: a navigation discards the scripts and styles of the page before it.",
  "CSS counts matched rules. Text around rules, and at-rules such as @font-face, count as unused.",
  "Workers and cross-process frames are not included.",
];

export async function startCoverage(cdp: CDPSession, captureSource: boolean): Promise<HeavyCollector> {
  const sheets = new Map<string, string>();
  cdp.on("CSS.styleSheetAdded", ({ header }) => {
    if (header.sourceURL) sheets.set(header.styleSheetId, header.sourceURL);
  });
  cdp.on("CSS.styleSheetRemoved", ({ styleSheetId }) => sheets.delete(styleSheetId));
  await cdp.send("Debugger.enable"); // needed to read script text
  await cdp.send("Debugger.setSkipAllPauses", { skip: true });
  await cdp.send("Profiler.enable");
  await cdp.send("Profiler.startPreciseCoverage", { callCount: true, detailed: true });
  await cdp.send("DOM.enable");
  await cdp.send("CSS.enable");
  await cdp.send("CSS.startRuleUsageTracking");

  return {
    async stop() {
      const entries: CoverageEntry[] = [];
      const sources: Record<string, string> = {};
      let unreadable = 0;
      let total = 0;
      const add = (kind: "js" | "css", id: string, url: string, text: string, used: Range[]) => {
        const entry: CoverageEntry = {
          id,
          kind,
          url: redactUrl(url),
          units: text.length,
          utf8Bytes: Buffer.byteLength(text),
          usedUnits: covered(used),
          used,
          hasSource: captureSource,
          originals: null,
        };
        total += text.length;
        if (total > MAX_SOURCE_UNITS) throw new Error("coverage sources exceed the 100 million character limit");
        entries.push(entry);
        if (captureSource) sources[id] = text;
      };

      const { result } = await cdp.send("Profiler.takePreciseCoverage");
      for (const script of result) {
        // Scripts without a URL are eval code and Lagball's own page probe.
        if (!script.url) continue;
        try {
          const { scriptSource } = await cdp.send("Debugger.getScriptSource", { scriptId: script.scriptId });
          add("js", `js-${script.scriptId}`, script.url, scriptSource, executedRanges(script.functions));
        } catch {
          unreadable++; // its document is gone
        }
      }
      const { ruleUsage } = await cdp.send("CSS.stopRuleUsageTracking");
      const bySheet = Map.groupBy(ruleUsage, (r) => r.styleSheetId);
      let index = 0;
      for (const [styleSheetId, url] of sheets) {
        const used = (bySheet.get(styleSheetId) ?? []).filter((r) => r.used);
        try {
          const { text } = await cdp.send("CSS.getStyleSheetText", { styleSheetId });
          add("css", `css-${index++}`, url, text, union(used.map((r) => [r.startOffset, r.endOffset])));
        } catch {
          unreadable++;
        }
      }
      await cdp.send("Profiler.stopPreciseCoverage");
      await cdp.send("Debugger.disable");

      const view: CoverageView = {
        entries: entries.sort((a, b) => b.units - b.usedUnits - (a.units - a.usedUnits)),
        limitations: LIMITATIONS,
      };
      return {
        files: {
          "coverage.json": Buffer.from(JSON.stringify(view)),
          ...(captureSource ? { "sources.json": Buffer.from(JSON.stringify(sources)) } : {}),
        },
        partial: unreadable ? `${unreadable} script(s) or stylesheet(s) were gone before coverage could be read` : null,
      };
    },
  };
}

declare module "@paulirish/trace_engine/analyze-trace.mjs" {
  export function analyzeEvents(events: readonly object[]): Promise<{
    parsedTrace: {
      data: { Warnings: { perWarning: Map<string, { dur: number; pid: number; tid: number; ts: number }[]> } };
    };
  }>;
}

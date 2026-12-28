"use client";

import { useEffect, useState } from "react";
import { detectSystem, recommend } from "@/lib/platform";
import type { Build } from "@/lib/releases";

interface HighEntropyNavigator extends Navigator {
  readonly userAgentData?: { getHighEntropyValues(hints: string[]): Promise<{ architecture?: string }> };
}

/** Undefined until the browser was asked. */
export function useRecommended(builds: readonly Build[]): Build[] | undefined {
  const [result, setResult] = useState<Build[]>();
  useEffect(() => {
    let stale = false;
    const nav = navigator as HighEntropyNavigator;
    const system = detectSystem(nav.userAgent, nav.maxTouchPoints);
    const show = (arch: string | null) => {
      if (!stale) setResult(recommend(builds, system, arch));
    };
    if (nav.userAgentData)
      nav.userAgentData.getHighEntropyValues(["architecture"]).then(
        (values) => show(values.architecture || null),
        () => show(null), // the browser refused, so every build of the system is offered
      );
    else show(null);
    return () => {
      stale = true;
    };
  }, [builds]);
  return result;
}

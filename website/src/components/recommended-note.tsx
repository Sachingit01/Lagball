"use client";

import { megabytes } from "@/lib/format";
import { archName, SYSTEM_NAMES } from "@/lib/platform";
import type { Build } from "@/lib/releases";
import { useRecommended } from "./use-recommended";

/** One line below the download button. Its space is reserved, so nothing moves when the answer arrives. */
export function RecommendedNote({ builds, version }: { builds: readonly Build[]; version: string }) {
  const recommended = useRecommended(builds);
  const first = recommended?.[0];
  return (
    <p className="min-h-10 text-sm text-muted-foreground">
      Version {version}
      {recommended &&
        (first
          ? ` for ${SYSTEM_NAMES[first.system]}, ${
              recommended.length > 1
                ? recommended.map(archName).join(" or ")
                : `${archName(first)}, ${megabytes(first.bytes)}`
            }. Needs Google Chrome.`
          : " for Windows, macOS and Ubuntu. There is no build for this device.")}
    </p>
  );
}

"use client";

import { DownloadIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { megabytes } from "@/lib/format";
import { archName, SYSTEM_NAMES } from "@/lib/platform";
import type { Build } from "@/lib/releases";
import { useRecommended } from "./use-recommended";

/** The build for the visitor's computer. The complete list below works without JavaScript. */
export function RecommendedBuild({ builds }: { builds: readonly Build[] }) {
  const recommended = useRecommended(builds);
  if (!recommended) return <p className="min-h-24 text-muted-foreground">Checking which build fits this device.</p>;
  if (!recommended.length)
    return (
      <p className="min-h-24 max-w-xl text-lg">
        There is no build for this device. PULSE runs on Windows, macOS and Ubuntu computers: all builds are listed
        below.
      </p>
    );
  return (
    <div className="min-h-24">
      <div className="flex flex-wrap gap-3">
        {recommended.map((build) => (
          <Button key={build.fileName} size="lg" asChild>
            <a href={build.url}>
              <DownloadIcon />
              Download for {SYSTEM_NAMES[build.system]}, {archName(build)}
            </a>
          </Button>
        ))}
      </div>
      <p className="mt-3 text-sm text-muted-foreground">
        {recommended.length > 1
          ? "Your browser does not say which processor this Mac has. Look under Apple menu > About This Mac."
          : `${recommended[0]?.fileName}, ${megabytes(recommended[0]?.bytes ?? 0)}. Recommended for this computer.`}
      </p>
    </div>
  );
}

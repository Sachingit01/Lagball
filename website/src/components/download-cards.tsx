"use client";

import { DownloadIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { megabytes } from "@/lib/format";
import { archName, SYSTEM_NAMES } from "@/lib/platform";
import type { Build, System } from "@/lib/releases";
import { CopyButton } from "./copy-button";
import { SystemIcon } from "./system-icon";
import { useRecommended } from "./use-recommended";

const SYSTEMS: readonly { system: System; requires: string }[] = [
  { system: "macos", requires: "Apple silicon or Intel. Tested on macOS 15." },
  { system: "windows", requires: "64-bit (x64). Tested on Windows Server 2025." },
  { system: "linux", requires: "64-bit (x64), as a Debian package. Tested on Ubuntu 24.04." },
];
const extension = (fileName: string) => fileName.slice(fileName.lastIndexOf("."));

/** One column per system. It works without JavaScript; the script only marks the visitor's system. */
export function DownloadCards({ builds }: { builds: readonly Build[] }) {
  const recommended = useRecommended(builds);
  return (
    <>
      <div className="grid rounded-md border max-lg:divide-y lg:grid-cols-3 lg:divide-x">
        {SYSTEMS.map(({ system, requires }) => {
          // "arm64" sorts before "x64", so Apple silicon is offered first.
          const own = builds.filter((b) => b.system === system).sort((a, b) => a.arch.localeCompare(b.arch));
          const yours = recommended?.[0]?.system === system;
          // Several matches mean that the browser did not say which processor this Mac has.
          const main = (yours ? recommended?.[0] : undefined) ?? own[0];
          const mac = system === "macos";
          return (
            <article
              key={system}
              aria-labelledby={`card-${system}`}
              className={`relative flex min-w-0 flex-col p-7 lg:p-9 ${yours ? "bg-card" : ""}`}
            >
              {yours && <span aria-hidden="true" className="absolute inset-x-0 -top-px h-0.5 bg-primary" />}
              <div className="flex min-h-7 items-start justify-between gap-4">
                <SystemIcon system={system} className="size-7" />
                {yours && <span className="rounded-sm border px-2 py-0.5 text-xs">Your system</span>}
              </div>
              <h3 id={`card-${system}`} className="mt-5 text-3xl font-semibold tracking-tight">
                {SYSTEM_NAMES[system]}
              </h3>
              <p className="mt-2 text-sm text-muted-foreground lg:min-h-10">{requires}</p>
              {main ? (
                <Button size="lg" variant={yours ? "default" : "outline"} asChild className="mt-6 self-start">
                  <a href={main.url}>
                    <SystemIcon system={system} />
                    Download for {mac ? archName(main) : SYSTEM_NAMES[system]}
                  </a>
                </Button>
              ) : (
                <p className="mt-6">No build in this version.</p>
              )}
              <h4 className="mt-10 border-b pb-2 text-sm text-muted-foreground">All builds</h4>
              <ul>
                {own.map((build) => (
                  <li key={build.fileName} className="flex items-center gap-3 border-b py-2 text-sm">
                    <span className="mr-auto font-medium">{archName(build)}</span>
                    <span className="font-mono text-xs text-muted-foreground">{extension(build.fileName)}</span>
                    <span className="w-16 text-right text-muted-foreground tabular-nums">{megabytes(build.bytes)}</span>
                    {build.sha256 && (
                      <CopyButton text={build.sha256} label={`Copy the SHA-256 checksum of ${build.fileName}`} />
                    )}
                    <Button variant="ghost" size="icon-sm" asChild>
                      <a href={build.url} download aria-label={`Download ${build.fileName}`}>
                        <DownloadIcon />
                      </a>
                    </Button>
                  </li>
                ))}
              </ul>
            </article>
          );
        })}
      </div>
      <p className="mt-4 text-center text-sm text-muted-foreground">
        {recommended?.length === 0 && "There is no build for this device. Lagball runs on computers only. "}
        {(recommended?.length ?? 0) > 1 &&
          "Mac: look under Apple menu > About This Mac to see which processor you have. "}
        The buttons with two sheets copy the SHA-256 checksum of a file.
      </p>
    </>
  );
}

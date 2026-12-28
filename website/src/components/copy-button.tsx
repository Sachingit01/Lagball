"use client";

import { cn } from "cn";
import { CheckIcon, CopyIcon } from "lucide-react";
import { useState } from "react";

/** Copies the code block it stands next to, or `text`. */
export function CopyButton({ text, label = "Copy", className }: { text?: string; label?: string; className?: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  return (
    <button
      type="button"
      className={cn(
        "inline-flex size-8 items-center justify-center rounded-md border bg-card text-muted-foreground transition-colors hover:text-foreground",
        className,
      )}
      onClick={(event) => {
        const code = text ?? event.currentTarget.parentElement?.querySelector("pre")?.textContent ?? "";
        navigator.clipboard.writeText(code).then(
          () => setState("copied"),
          () => setState("failed"),
        );
        setTimeout(() => setState("idle"), 2000);
      }}
    >
      {state === "copied" ? <CheckIcon className="size-4 text-primary" /> : <CopyIcon className="size-4" />}
      <span className="sr-only" aria-live="polite">
        {state === "copied" ? "Copied" : state === "failed" ? "Copying is not allowed by the browser" : label}
      </span>
    </button>
  );
}

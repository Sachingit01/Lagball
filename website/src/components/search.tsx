"use client";

import { cn } from "cn";
import { SearchIcon } from "lucide-react";
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";

// The dialog and the index are loaded when somebody searches for the first time.
const SearchDialog = dynamic(() => import("./search-dialog"), { ssr: false });

/** `shortcut` is set on one button per page, so that Ctrl+K opens a single dialog. */
export function SearchButton({ shortcut = false, className }: { shortcut?: boolean; className?: string }) {
  const [open, setOpen] = useState(false);
  const [used, setUsed] = useState(false);
  const show = () => {
    setUsed(true);
    setOpen(true);
  };
  useEffect(() => {
    if (!shortcut) return;
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setUsed(true);
        setOpen((current) => !current);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [shortcut]);
  return (
    <>
      <button
        type="button"
        onClick={show}
        className={cn(
          "inline-flex h-9 items-center gap-2 rounded-md border bg-card px-3 text-sm text-muted-foreground transition-colors hover:border-input hover:text-foreground",
          className,
        )}
      >
        <SearchIcon aria-hidden="true" className="size-4" />
        <span>Search docs</span>
        <kbd className="ml-auto hidden font-mono text-xs lg:inline">Ctrl K</kbd>
      </button>
      {used && <SearchDialog open={open} onOpenChange={setOpen} />}
    </>
  );
}

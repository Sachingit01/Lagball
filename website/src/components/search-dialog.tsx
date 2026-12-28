"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Command, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { type SearchEntry, search } from "@/lib/search";

let index: Promise<SearchEntry[]> | undefined;
async function load(): Promise<SearchEntry[]> {
  const response = await fetch("/search.json");
  if (!response.ok) throw new Error(`The search index answered ${response.status}`);
  return response.json();
}

export default function SearchDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const router = useRouter();
  const [entries, setEntries] = useState<SearchEntry[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState("");
  useEffect(() => {
    if (!open) return;
    index ??= load();
    index.then(
      (loaded) => {
        setEntries(loaded);
        setFailed(false);
      },
      () => {
        index = undefined; // the next opening tries again
        setFailed(true);
      },
    );
  }, [open]);

  const results = entries ? search(entries, query) : [];
  const message = failed
    ? "The search could not be loaded. Close this window and try again."
    : !query.trim()
      ? "Type a view, a metric or a problem, such as LCP or waterfall."
      : entries
        ? results.length
          ? ""
          : `Nothing found for "${query}". Try a shorter word.`
        : "Loading";
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showCloseButton={false} className="top-[12vh] translate-y-0 gap-0 overflow-hidden p-0 sm:max-w-xl">
        <DialogTitle className="sr-only">Search the documentation</DialogTitle>
        <DialogDescription className="sr-only">Results appear while you type.</DialogDescription>
        <Command shouldFilter={false} label="Search the documentation">
          <CommandInput placeholder="Search the documentation" value={query} onValueChange={setQuery} />
          <CommandList className="max-h-[60vh] p-1.5">
            {results.map((entry) => (
              <CommandItem
                key={entry.href}
                value={entry.href}
                onSelect={() => {
                  onOpenChange(false);
                  router.push(entry.href);
                }}
                className="block px-3 py-2.5"
              >
                <div className="font-medium">
                  {entry.page}
                  {entry.heading && <span className="text-muted-foreground"> / {entry.heading}</span>}
                </div>
                <div className="truncate text-muted-foreground">{entry.text}</div>
              </CommandItem>
            ))}
          </CommandList>
        </Command>
        <p role="status" className={message ? "px-4 pb-5 text-sm text-muted-foreground" : "sr-only"}>
          {message || `${results.length} results`}
        </p>
      </DialogContent>
    </Dialog>
  );
}

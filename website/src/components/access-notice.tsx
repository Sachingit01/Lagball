import { site } from "@/config/site";

/** Shown while GitHub answers visitors with "not found". It disappears by itself when the repository is public. */
export function AccessNotice() {
  return (
    <aside aria-label="Access" className="border-l-2 border-l-warning bg-muted px-4 py-3 leading-relaxed">
      <p className="font-semibold">The repository is not public yet</p>
      <p className="mt-1 text-muted-foreground">
        Downloads, source code and issues on GitHub open only for people who have access to {site.repository}. Everybody
        else sees a &quot;not found&quot; page there.
      </p>
    </aside>
  );
}

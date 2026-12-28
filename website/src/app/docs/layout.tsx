import type { ReactNode } from "react";
import { DocsNav } from "@/components/docs/docs-nav";

export default function DocsLayout({ children }: { children: ReactNode }) {
  return (
    <div className="shell lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-12">
      <details className="group mt-4 rounded-md border lg:hidden">
        <summary className="px-4 py-3 text-sm font-medium">All documentation pages</summary>
        <div className="border-t px-4 pb-4">
          <DocsNav label="Documentation, small screens" />
        </div>
      </details>
      <div className="sticky top-16 hidden h-[calc(100dvh-4rem)] overflow-y-auto border-r py-8 pr-4 lg:block">
        <DocsNav label="Documentation" />
      </div>
      {children}
    </div>
  );
}

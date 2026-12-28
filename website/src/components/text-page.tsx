import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { ReactNode } from "react";
import { renderMarkdown } from "@/lib/mdx";

export function PageHead({ title, center, children }: { title: string; center?: boolean; children?: ReactNode }) {
  return (
    <header className="border-b">
      <div className={`shell pt-16 pb-12 md:pt-24 ${center ? "text-center" : ""}`}>
        <h1 className="display text-[2.6rem] sm:text-5xl md:text-6xl">{title}</h1>
        {children && (
          <div className={`mt-5 max-w-2xl text-lg leading-relaxed text-muted-foreground ${center ? "mx-auto" : ""}`}>
            {children}
          </div>
        )}
      </div>
      <div className="ruler" aria-hidden="true" />
    </header>
  );
}

/** A plain page from a file in src/content. */
export async function TextPage({ title, intro, file }: { title: string; intro: string; file: string }) {
  const source = await readFile(join(process.cwd(), "src/content", file), "utf8");
  return (
    <>
      <PageHead title={title}>{intro}</PageHead>
      <div className="shell py-14">
        <div className="prose">{await renderMarkdown(source)}</div>
      </div>
    </>
  );
}

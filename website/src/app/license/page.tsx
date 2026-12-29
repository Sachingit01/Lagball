import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { PageHead } from "@/components/text-page";
import { site } from "@/config/site";
import { pageMetadata } from "@/lib/page-metadata";

const INTRO = "Lagball is open source under the Apache License, Version 2.0.";
export const metadata = pageMetadata("License", INTRO, "/license");

export default async function LicensePage() {
  const text = await readFile(join(process.cwd(), "src/content/license.txt"), "utf8");
  return (
    <>
      <PageHead title="License">
        {INTRO} You may use, change and distribute it, also commercially, under the conditions below. Only the full text
        is binding.
      </PageHead>
      <div className="shell py-14">
        <p className="prose">
          Lagball contains packages of other authors. Their licenses are listed in the{" "}
          <a href={`${site.links.github}/blob/main/THIRD-PARTY-NOTICES.md`}>third-party notices</a>.
        </p>
        <div className="mt-8 max-w-[52rem] rounded-md border bg-card p-6 font-mono text-[0.8rem] leading-relaxed break-words whitespace-pre-wrap">
          {text}
        </div>
      </div>
    </>
  );
}

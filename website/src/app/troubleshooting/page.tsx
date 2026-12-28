import { TextPage } from "@/components/text-page";
import { pageMetadata } from "@/lib/page-metadata";

const TITLE = "Troubleshooting";
const INTRO = "Known problems and what to do about them.";
// The same text as in the documentation, which is the canonical address for search engines.
export const metadata = pageMetadata(TITLE, INTRO, "/docs/troubleshooting");

export default function Page() {
  return <TextPage title={TITLE} intro={INTRO} file="docs/troubleshooting.mdx" />;
}

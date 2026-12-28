import { TextPage } from "@/components/text-page";
import { pageMetadata } from "@/lib/page-metadata";

const TITLE = "Contributing";
const INTRO = "How to report a problem, propose a change and get it merged.";
// The same text as in the documentation, which is the canonical address for search engines.
export const metadata = pageMetadata(TITLE, INTRO, "/docs/contributing");

export default function Page() {
  return <TextPage title={TITLE} intro={INTRO} file="docs/contributing.mdx" />;
}

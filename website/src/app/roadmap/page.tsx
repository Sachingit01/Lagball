import { TextPage } from "@/components/text-page";
import { pageMetadata } from "@/lib/page-metadata";

const TITLE = "Roadmap";
const INTRO = "What is being built, what comes next, and what is only an idea.";
export const metadata = pageMetadata(TITLE, INTRO, "/roadmap");

export default function Page() {
  return <TextPage title={TITLE} intro={INTRO} file="pages/roadmap.mdx" />;
}

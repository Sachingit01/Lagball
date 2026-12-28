import { TextPage } from "@/components/text-page";
import { pageMetadata } from "@/lib/page-metadata";

const TITLE = "Privacy policy";
const INTRO = "What the application and this website do with data.";
export const metadata = pageMetadata(TITLE, INTRO, "/privacy");

export default function Page() {
  return <TextPage title={TITLE} intro={INTRO} file="pages/privacy.mdx" />;
}

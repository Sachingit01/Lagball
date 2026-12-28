import type { Metadata } from "next";
import { site } from "@/config/site";

// Next.js drops the image of src/app/opengraph-image.tsx from pages that describe themselves.
const SHARING_IMAGE = { url: "/opengraph-image", width: 1200, height: 630, alt: site.title };

/** Title, description, canonical address and sharing data of one page. */
export function pageMetadata(title: string, description: string, path: string): Metadata {
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { type: "website", siteName: site.name, title, description, url: path, images: [SHARING_IMAGE] },
    twitter: { card: "summary_large_image", title, description, images: [SHARING_IMAGE] },
  };
}

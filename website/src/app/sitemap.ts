import type { MetadataRoute } from "next";
import { allDocs, docHref } from "@/config/docs";
import { site } from "@/config/site";

// /contributing and /troubleshooting repeat documentation pages, so only the canonical addresses are listed.
const PAGES = ["/", "/features", "/downloads", "/changelog", "/roadmap", "/license", "/privacy"];

export default function sitemap(): MetadataRoute.Sitemap {
  return [...PAGES, ...allDocs.map((doc) => docHref(doc.slug))].map((path) => ({
    url: new URL(path, site.url).toString(),
  }));
}

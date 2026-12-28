// Packages Vite must not bundle: native code, or runtime file access relative to their own folder.
export const EXTERNAL = ["better-sqlite3", "playwright", "playwright-core", "lighthouse", "puppeteer-core"];

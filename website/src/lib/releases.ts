// Published releases and repository facts. The API is read without a token on purpose: only what a visitor can
// also open counts as public.
import { site } from "../config/site.ts";
import snapshot from "../content/releases.json" with { type: "json" };

const REFRESH_SECONDS = 3600;
const TIMEOUT_MS = 8_000;

export type System = "windows" | "macos" | "linux";
export type Channel = "stable" | "beta" | "experimental";
export interface Build {
  readonly fileName: string;
  readonly url: string;
  readonly bytes: number;
  readonly sha256: string | null;
  readonly system: System;
  readonly arch: "x64" | "arm64";
}
export interface Release {
  readonly tag: string;
  readonly version: string;
  readonly channel: Channel;
  readonly publishedAt: string;
  readonly notes: string;
  readonly url: string;
  readonly builds: readonly Build[];
  readonly checksumsUrl: string | null;
}
export interface Repository {
  readonly stars: number;
  readonly forks: number;
  readonly openIssues: number;
}
interface ApiRelease {
  tag_name: string;
  body: string | null;
  html_url: string;
  prerelease: boolean;
  draft?: boolean;
  published_at: string | null;
  assets: { name: string; size: number; digest?: string | null; browser_download_url: string }[];
}

/** Null for files that are not installers, such as SHA256SUMS. */
export function parseBuild(asset: ApiRelease["assets"][number]): Build | null {
  const { name } = asset;
  const system: System | null = name.endsWith("-setup.exe")
    ? "windows"
    : name.endsWith(".dmg")
      ? "macos"
      : name.endsWith(".deb")
        ? "linux"
        : null;
  if (!system) return null;
  return {
    fileName: name,
    url: asset.browser_download_url,
    bytes: asset.size,
    sha256: asset.digest?.startsWith("sha256:") ? asset.digest.slice(7) : null,
    system,
    arch: name.includes("arm64") ? "arm64" : "x64",
  };
}

export function channelOf(tag: string, prerelease: boolean): Channel {
  if (!prerelease && !tag.includes("-")) return "stable";
  return /beta|rc/i.test(tag) ? "beta" : "experimental";
}

export function parseReleases(raw: readonly ApiRelease[]): Release[] {
  return raw
    .filter((r) => !r.draft && r.published_at !== null)
    .map((r) => ({
      tag: r.tag_name,
      version: r.tag_name.replace(/^v/, ""),
      channel: channelOf(r.tag_name, r.prerelease),
      publishedAt: r.published_at as string,
      notes: r.body ?? "",
      url: r.html_url,
      builds: r.assets.map(parseBuild).filter((b) => b !== null),
      checksumsUrl: r.assets.find((a) => a.name === "SHA256SUMS")?.browser_download_url ?? null,
    }))
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
}

type Reply<T> = { readonly status: "ok"; readonly data: T } | { readonly status: "private" | "unknown" };

async function github<T>(path: string): Promise<Reply<T>> {
  try {
    const response = await fetch(`https://api.github.com/repos/${site.repository}${path}`, {
      headers: { Accept: "application/vnd.github+json" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      next: { revalidate: REFRESH_SECONDS },
    });
    if (response.ok) return { status: "ok", data: (await response.json()) as T };
    if (response.status === 404) return { status: "private" };
    console.warn(`GitHub answered ${response.status} for ${path || "the repository"}. The saved releases are used.`);
  } catch (error) {
    console.warn(`GitHub could not be reached: ${(error as Error).message}. The saved releases are used.`);
  }
  return { status: "unknown" };
}

export interface Distribution {
  readonly releases: readonly Release[];
  /** The newest stable release, or null before the first one. */
  readonly latest: Release | null;
  /** False when GitHub says that visitors cannot open the repository, so its files cannot be downloaded. */
  readonly isPublic: boolean;
  readonly repository: Repository | null;
}

export async function getDistribution(): Promise<Distribution> {
  const [releases, repository] = await Promise.all([
    github<ApiRelease[]>("/releases?per_page=50"),
    github<{ stargazers_count: number; forks_count: number; open_issues_count: number }>(""),
  ]);
  const list = parseReleases(releases.status === "ok" ? releases.data : snapshot);
  return {
    releases: list,
    latest: list.find((r) => r.channel === "stable") ?? null,
    isPublic: repository.status !== "private",
    repository:
      repository.status === "ok"
        ? {
            stars: repository.data.stargazers_count,
            forks: repository.data.forks_count,
            openIssues: repository.data.open_issues_count,
          }
        : null,
  };
}

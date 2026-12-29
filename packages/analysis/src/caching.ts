// What the response headers allow the browser to reuse, next to what it did reuse in this session.
import type { NetworkRequest } from "@lagball/contracts";

export type Reuse = "stored" | "checked" | "guessed" | "not-stored";
export interface CachePolicy {
  readonly reuse: Reuse;
  /** Seconds that the copy counts as fresh. Null when the headers do not say. */
  readonly freshSec: number | null;
}
export interface CacheRow extends CachePolicy {
  readonly request: NetworkRequest;
  /** Why a repeat visit costs more than needed, or null. */
  readonly problem: string | null;
}

const STATIC = new Set(["Script", "Stylesheet", "Font", "Image", "Media"]);
const WEEK = 7 * 24 * 3600;

export function cachePolicy(headers: Readonly<Record<string, string>>): CachePolicy {
  const directives = new Map(
    (headers["cache-control"] ?? "")
      .toLowerCase()
      .split(",")
      .map((part): [string, string] => {
        const [name = "", value = ""] = part.trim().split("=", 2);
        return [name, value];
      }),
  );
  if (directives.has("no-store")) return { reuse: "not-stored", freshSec: null };
  if (directives.has("no-cache")) return { reuse: "checked", freshSec: 0 };
  const maxAge = directives.get("max-age")?.replaceAll('"', "");
  if (maxAge !== undefined && /^\d+$/.test(maxAge)) {
    // Time spent in shared caches counts.
    const freshSec = Math.max(0, Number(maxAge) - (Number(headers.age) || 0));
    return { reuse: freshSec > 0 ? "stored" : "checked", freshSec };
  }
  if (headers.expires) {
    // Anything that is not an HTTP date, such as 0, means that the copy is already stale.
    const until = headers.expires.endsWith("GMT") ? Date.parse(headers.expires) : Number.NaN;
    if (Number.isNaN(until)) return { reuse: "checked", freshSec: 0 };
    const sent = Date.parse(headers.date ?? "");
    if (Number.isNaN(sent)) return { reuse: "stored", freshSec: null };
    const freshSec = Math.max(0, (until - sent) / 1000);
    return { reuse: freshSec > 0 ? "stored" : "checked", freshSec };
  }
  if (headers["last-modified"]) return { reuse: "guessed", freshSec: null };
  return { reuse: headers.etag ? "checked" : "not-stored", freshSec: null };
}

function problemOf(request: NetworkRequest, { reuse, freshSec }: CachePolicy): string | null {
  if (!STATIC.has(request.type)) return null;
  if (reuse === "not-stored") return "Downloaded again on every visit";
  if (reuse === "checked") return "The server is asked on every visit";
  if (reuse === "guessed") return "No lifetime is set, so the browser guesses one";
  return freshSec !== null && freshSec < WEEK ? "Kept for less than a week" : null;
}

/** Successful GET responses from the network or a cache, largest transfer first. */
export function cachingReport(requests: readonly NetworkRequest[]): CacheRow[] {
  return requests
    .filter((r) => r.method === "GET" && r.state === "finished" && /^https?:/.test(r.url) && (r.status ?? 500) < 400)
    .map((request) => {
      const policy = cachePolicy(request.responseHeaders);
      return { request, ...policy, problem: problemOf(request, policy) };
    })
    .sort((a, b) => (b.request.decodedBytes ?? 0) - (a.request.decodedBytes ?? 0));
}

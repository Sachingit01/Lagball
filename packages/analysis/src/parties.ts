// First and third party grouping. "First party" is the recorded host plus the domains the user listed.
import type { CpuView, NetworkRequest, PageResources, ResourceReport } from "@lagball/contracts";
import { getDomain } from "tldts-icann";

const hostOf = (url: string) => (URL.canParse(url) ? new URL(url).hostname : "");

export function isFirstParty(url: string, pageUrl: string, firstParty: readonly string[]): boolean {
  const host = hostOf(url);
  // data: and blob: resources have no host and are part of the page.
  return host === "" || host === hostOf(pageUrl) || firstParty.some((d) => host === d || host.endsWith(`.${d}`));
}

export function resourceReport(input: {
  readonly requests: readonly NetworkRequest[];
  readonly page: PageResources | null;
  readonly cpu: CpuView | null;
  readonly pageUrl: string;
  readonly firstParty: readonly string[];
}): ResourceReport {
  const { requests, page, cpu, pageUrl, firstParty } = input;
  type Party = ResourceReport["parties"][number];
  const parties = new Map<string, Party>();
  const partyOf = (url: string): Party => {
    const first = isFirstParty(url, pageUrl, firstParty);
    const host = hostOf(url);
    const domain = first ? hostOf(pageUrl) || "this page" : (getDomain(host) ?? host);
    // The key keeps a third party apart when it shares a registrable domain, as on shared hosting.
    const key = `${first} ${domain}`;
    let party = parties.get(key);
    if (!party) {
      party = {
        domain,
        firstParty: first,
        requests: 0,
        failed: 0,
        transferBytes: 0,
        decodedBytes: 0,
        cpuSelfMs: cpu ? 0 : null,
      };
      parties.set(key, party);
    }
    return party;
  };
  for (const r of requests) {
    const party = partyOf(r.url);
    party.requests++;
    if (r.state === "failed" || (r.status ?? 0) >= 400) party.failed++;
    party.transferBytes += r.encodedBytes ?? 0;
    party.decodedBytes += r.decodedBytes ?? 0;
  }
  let unattributedCpuMs = cpu ? 0 : null;
  for (const fn of cpu?.functions ?? []) {
    if (hostOf(fn.url)) {
      const party = partyOf(fn.url);
      party.cpuSelfMs = (party.cpuSelfMs ?? 0) + fn.selfMs;
    } else unattributedCpuMs = (unattributedCpuMs ?? 0) + fn.selfMs;
  }
  return {
    page,
    parties: [...parties.values()].sort((a, b) => b.transferBytes - a.transferBytes),
    unattributedCpuMs,
  };
}

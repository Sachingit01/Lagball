import type { NetworkRequest } from "@lagball/contracts";
import { expect, test } from "vitest";
import { cachePolicy, cachingReport } from "./caching.ts";

test.each([
  ["no-store wins over max-age", { "cache-control": "max-age=60, no-store" }, "not-stored", null],
  ["no-cache", { "cache-control": "No-Cache" }, "checked", 0],
  ["max-age", { "cache-control": 'public, max-age="600"' }, "stored", 600],
  ["max-age is shortened by age", { "cache-control": "max-age=600", age: "100" }, "stored", 500],
  ["an age above max-age", { "cache-control": "max-age=60", age: "100" }, "checked", 0],
  ["max-age=0", { "cache-control": "max-age=0" }, "checked", 0],
  ["max-age wins over expires", { "cache-control": "max-age=5", expires: "0" }, "stored", 5],
  ["an invalid expires date", { expires: "0" }, "checked", 0],
  ["expires", { expires: "Wed, 21 Oct 2099 07:28:00 GMT" }, "stored", null],
  [
    "expires counts from the date of the response",
    { expires: "Wed, 21 Oct 2015 07:29:00 GMT", date: "Wed, 21 Oct 2015 07:28:00 GMT" },
    "stored",
    60,
  ],
  ["only last-modified", { "last-modified": "Wed, 21 Oct 2015 07:28:00 GMT" }, "guessed", null],
  ["only an etag", { etag: '"a"' }, "checked", null],
  ["nothing", {}, "not-stored", null],
] as const)("%s", (_, headers, reuse, freshSec) => {
  expect(cachePolicy(headers)).toEqual({ reuse, freshSec });
});

test("the report names costly static files and leaves other requests alone", () => {
  const request = (url: string, change: Partial<NetworkRequest>) =>
    ({ url, method: "GET", state: "finished", status: 200, responseHeaders: {}, ...change }) as NetworkRequest;
  const report = cachingReport([
    request("https://a.test/page", { type: "Document", decodedBytes: 1 }),
    request("https://a.test/app.js", { type: "Script", decodedBytes: 9 }),
    request("https://a.test/old.js", {
      type: "Script",
      decodedBytes: 5,
      responseHeaders: { "cache-control": "max-age=60" },
    }),
    request("https://a.test/post", { method: "POST" }),
    request("https://a.test/gone.js", { status: 404 }),
    request("data:text/css,x", {}),
  ]);
  expect(report.map((r) => [r.request.url, r.problem])).toEqual([
    ["https://a.test/app.js", "Downloaded again on every visit"],
    ["https://a.test/old.js", "Kept for less than a week"],
    ["https://a.test/page", null],
  ]);
});

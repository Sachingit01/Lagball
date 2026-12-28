import { expect, test } from "vitest";
import { redactText, redactUrl } from "./redact.ts";

test("removes credentials, fragments and sensitive query values", () => {
  expect(redactUrl("https://u:p@host/a?access_token=abc&page=2#frag")).toBe(
    "https://host/a?access_token=REDACTED&page=2",
  );
  expect(redactUrl("data:image/png;base64,AAAA")).toBe("data:image/png;base64,REDACTED");
});

test("scrubs secrets in free text", () => {
  const out = redactText("Bearer abc.def password=hunter2 a@b.com https://x.test/?api_key=1");
  for (const secret of ["abc.def", "hunter2", "a@b.com", "api_key=1"]) expect(out).not.toContain(secret);
});

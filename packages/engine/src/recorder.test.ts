import { expect, test } from "vitest";
import { assertTransition, resolveTarget } from "./recorder.ts";

test("session states only move forward and terminal states are final", () => {
  expect(() => assertTransition("recording", "stopping")).not.toThrow();
  expect(() => assertTransition("completed", "cancelled")).toThrow("cannot become");
  expect(() => assertTransition("created", "completed")).toThrow("cannot become");
});

test("a path cannot leave the environment origin", () => {
  expect(resolveTarget("http://localhost:3000/", "/a?b=1")).toBe("http://localhost:3000/a?b=1");
  for (const path of ["https://elsewhere.test/", "//elsewhere.test/x", "javascript:alert(1)"]) {
    expect(() => resolveTarget("http://localhost:3000/", path)).toThrow();
  }
});

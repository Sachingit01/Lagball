import { expect, test } from "vitest";
import { setupCommand } from "./setup-event.ts";

test("installer flags manage the shortcut, anything else starts the app", () => {
  expect(setupCommand("--squirrel-install", "lagball.exe")).toEqual(["--createShortcut=lagball.exe"]);
  expect(setupCommand("--squirrel-updated", "lagball.exe")).toEqual(["--createShortcut=lagball.exe"]);
  expect(setupCommand("--squirrel-uninstall", "lagball.exe")).toEqual(["--removeShortcut=lagball.exe"]);
  expect(setupCommand("--squirrel-obsolete", "lagball.exe")).toEqual([]);
  for (const flag of [undefined, "--squirrel-firstrun", ".", "toString"]) expect(setupCommand(flag, "x")).toBeNull();
});

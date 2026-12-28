import { expect, test } from "vitest";
import { setupCommand } from "./setup-event.ts";

test("installer flags manage the shortcut, anything else starts the app", () => {
  expect(setupCommand("--squirrel-install", "pulse.exe")).toEqual(["--createShortcut=pulse.exe"]);
  expect(setupCommand("--squirrel-updated", "pulse.exe")).toEqual(["--createShortcut=pulse.exe"]);
  expect(setupCommand("--squirrel-uninstall", "pulse.exe")).toEqual(["--removeShortcut=pulse.exe"]);
  expect(setupCommand("--squirrel-obsolete", "pulse.exe")).toEqual([]);
  for (const flag of [undefined, "--squirrel-firstrun", ".", "toString"]) expect(setupCommand(flag, "x")).toBeNull();
});

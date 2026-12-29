// Where the engine keeps its database and artifacts. Stored outside that folder so it can be found at startup.

import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { app } from "electron";

const pointer = () => join(app.getPath("userData"), "location.json");

export function dataLocation(): string {
  if (!existsSync(pointer())) return join(app.getPath("userData"), "data");
  const { dataDir } = JSON.parse(readFileSync(pointer(), "utf8")) as { dataDir?: unknown };
  if (typeof dataDir !== "string" || !isAbsolute(dataDir)) throw new Error(`Invalid data folder in ${pointer()}`);
  return dataDir;
}

/** Accepts an empty folder or one that already holds Lagball data, so no unrelated files are mixed in. */
export function setDataLocation(folder: string): void {
  if (readdirSync(folder).length > 0 && !existsSync(join(folder, "pulse.sqlite"))) {
    throw new Error("Choose an empty folder or an existing Lagball data folder");
  }
  writeFileSync(pointer(), JSON.stringify({ dataDir: folder }));
}

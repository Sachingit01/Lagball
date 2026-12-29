// Fails unless the Windows setup, and every program file inside it, has a valid signature with a timestamp.
// Runs on Windows: pnpm check:signatures <setup.exe>
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { inflateRawSync } from "node:zlib";
import { isValid, readSignatures } from "../apps/desktop/windows-sign.ts";

type Entry = { name: string; data: Buffer };

const END = Buffer.from("PK\x05\x06", "latin1");
const DIRECTORY = 0x02014b50;

/** Entries of the last zip archive in the data. The setup program carries its archive as a resource. */
export function unzip(data: Buffer): Entry[] {
  for (let end = data.lastIndexOf(END); end >= 0; end = end === 0 ? -1 : data.lastIndexOf(END, end - 1)) {
    if (end + 22 > data.length) continue;
    const directory = end - data.readUInt32LE(end + 12);
    const start = directory - data.readUInt32LE(end + 16);
    if (start < 0 || directory >= end || data.readUInt32LE(directory) !== DIRECTORY) continue;
    return readEntries(data, start, directory, data.readUInt16LE(end + 10));
  }
  throw new Error("No archive found");
}

function readEntries(data: Buffer, start: number, directory: number, count: number): Entry[] {
  const entries: Entry[] = [];
  let at = directory;
  for (let index = 0; index < count; index++) {
    if (data.readUInt32LE(at) !== DIRECTORY) throw new Error("The archive is damaged");
    const method = data.readUInt16LE(at + 10);
    const size = data.readUInt32LE(at + 20);
    const nameLength = data.readUInt16LE(at + 28);
    const name = data.toString("utf8", at + 46, at + 46 + nameLength);
    const header = start + data.readUInt32LE(at + 42);
    const from = header + 30 + data.readUInt16LE(header + 26) + data.readUInt16LE(header + 28);
    const packed = data.subarray(from, from + size);
    if (method !== 0 && method !== 8) throw new Error(`Unknown compression of ${name}`);
    entries.push({ name, data: method === 0 ? packed : inflateRawSync(packed) });
    at += 46 + nameLength + data.readUInt16LE(at + 30) + data.readUInt16LE(at + 32);
  }
  return entries;
}

/** Found by content, because Windows does not care about the extension either. */
function isProgram(data: Buffer): boolean {
  if (data.length < 64 || data.toString("latin1", 0, 2) !== "MZ") return false;
  const header = data.readUInt32LE(0x3c);
  return data.toString("latin1", header, header + 4) === "PE\0\0";
}

/** The setup itself and every program file that it installs. */
export function shippedPrograms(name: string, setup: Buffer): Entry[] {
  const outer = unzip(setup);
  const packages = outer.filter((entry) => entry.name.endsWith(".nupkg"));
  if (packages.length !== 1) throw new Error(`Expected one .nupkg in the setup, found ${packages.length}`);
  const inner = packages.flatMap((entry) => unzip(entry.data));
  return [{ name, data: setup }, ...[...outer, ...inner].filter((entry) => isProgram(entry.data))];
}

export function problems(programs: Entry[], read: typeof readSignatures): string[] {
  const dir = mkdtempSync(join(tmpdir(), "pulse-signatures-"));
  try {
    const files = programs.map(({ name, data }, index) => {
      const file = join(dir, `${index}-${basename(name)}`);
      writeFileSync(file, data);
      return file;
    });
    return read(files).flatMap((signature, index) => {
      if (isValid(signature) && signature.timestamped) return [];
      const reason = isValid(signature) ? "no timestamp" : `${signature.status}, ${signature.type}`;
      return [`${programs[index]?.name}: ${reason}`];
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

if (import.meta.main) {
  const file = process.argv[2];
  if (!file) throw new Error("Usage: pnpm check:signatures <setup.exe>");
  const programs = shippedPrograms(basename(file), readFileSync(file));
  const found = problems(programs, readSignatures);
  for (const problem of found) console.error(problem);
  console.log(`${programs.length - found.length} of ${programs.length} program files are signed and timestamped.`);
  if (found.length > 0) process.exitCode = 1;
}

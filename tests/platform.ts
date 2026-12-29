// What differs between operating systems in the tests: where the packaged app is, and how processes are listed.
import { execFileSync } from "node:child_process";
import { join } from "node:path";

const out = join(import.meta.dirname, `../apps/desktop/out/Lagball-${process.platform}-${process.arch}`);
export const packagedApp = join(
  out,
  { win32: "lagball.exe", darwin: "Lagball.app/Contents/MacOS/lagball" }[process.platform as string] ?? "lagball",
);

/** Windows releases files a moment after the process that used them has ended. */
export const REMOVE = { recursive: true, force: true, maxRetries: 20, retryDelay: 250 } as const;

interface Process {
  readonly pid: number;
  readonly parent: number;
  readonly command: string;
}

function processes(): Process[] {
  const maxBuffer = 2 ** 26;
  if (process.platform === "win32") {
    const script =
      "Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,CommandLine | ConvertTo-Json -Compress";
    const json = execFileSync("powershell", ["-NoProfile", "-Command", script], { encoding: "utf8", maxBuffer });
    const list = JSON.parse(json) as { ProcessId: number; ParentProcessId: number; CommandLine: string | null }[];
    return list.map((p) => ({ pid: p.ProcessId, parent: p.ParentProcessId, command: p.CommandLine ?? "" }));
  }
  const text = execFileSync("ps", ["-axww", "-o", "pid=,ppid=,command="], { encoding: "utf8", maxBuffer });
  return text
    .split("\n")
    .map((line) => /^\s*(\d+)\s+(\d+)\s(.*)$/.exec(line))
    .filter((match) => match !== null)
    .map(([, pid, parent, command = ""]) => ({ pid: Number(pid), parent: Number(parent), command }));
}

export const processesUsing = (needle: string): number[] =>
  processes()
    .filter((p) => p.command.includes(needle) && p.pid !== process.pid)
    .map((p) => p.pid);

/** Living processes below `root` whose command line contains `match`. */
export function descendants(match: string, root = process.pid): number[] {
  const all = processes();
  const children = Map.groupBy(all, (p) => p.parent);
  const found = new Map<number, Process>();
  const queue = [root];
  for (const pid of queue) {
    for (const child of children.get(pid) ?? []) {
      if (child.pid === root || found.has(child.pid)) continue;
      found.set(child.pid, child);
      queue.push(child.pid);
    }
  }
  return [...found.values()].filter((p) => p.command.includes(match)).map((p) => p.pid);
}

export function isRunning(pid: number): boolean {
  return processes().some((p) => p.pid === pid);
}

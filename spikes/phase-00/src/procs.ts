// Linux-only process inspection, used to prove launch flags and cleanup.
import { readdirSync, readFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

export interface Proc {
  readonly pid: number;
  readonly cmdline: string;
}

function read(path: string): string {
  try {
    return readFileSync(path, "utf8");
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT" || code === "ESRCH") return ""; // process exited mid-scan
    throw error;
  }
}

export function descendants(root = process.pid): Proc[] {
  const children = new Map<number, number[]>();
  for (const name of readdirSync("/proc")) {
    if (!/^\d+$/.test(name)) continue;
    const stat = read(`/proc/${name}/stat`);
    const ppid = Number(stat.slice(stat.lastIndexOf(")") + 2).split(" ")[1]);
    const siblings = children.get(ppid);
    if (siblings) siblings.push(Number(name));
    else children.set(ppid, [Number(name)]);
  }
  const found: Proc[] = [];
  const queue = [...(children.get(root) ?? [])];
  for (let pid = queue.pop(); pid !== undefined; pid = queue.pop()) {
    found.push({ pid, cmdline: read(`/proc/${pid}/cmdline`).replaceAll("\0", " ") });
    queue.push(...(children.get(pid) ?? []));
  }
  return found;
}

export async function survivors(procs: readonly Proc[], timeoutMs = 5000): Promise<number[]> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    // A zombie has an empty cmdline and no longer runs.
    const alive = procs.filter((p) => read(`/proc/${p.pid}/cmdline`) !== "").map((p) => p.pid);
    if (alive.length === 0 || Date.now() > deadline) return alive;
    await sleep(100);
  }
}

export function launchSafety(procs: readonly Proc[]) {
  const all = procs.map((p) => p.cmdline).join("\n");
  return {
    processCount: procs.length,
    usesDebugPipe: all.includes("--remote-debugging-pipe"),
    exposesDebugPort: all.includes("--remote-debugging-port"),
    sandboxDisabled: all.includes("--no-sandbox"),
  };
}

export function assertSafeLaunch(safety: ReturnType<typeof launchSafety>): void {
  if (!safety.usesDebugPipe || safety.exposesDebugPort || safety.sandboxDisabled) {
    throw new Error(`Unsafe browser launch: ${JSON.stringify(safety)}`);
  }
}

import type { CommandInput, CommandName, CommandOutput, ErrorCode } from "@lagball/contracts";
import type { LagballBridge } from "../preload/preload.ts";

declare global {
  interface Window {
    lagball: LagballBridge;
  }
}

export class CommandError extends Error {
  readonly code: ErrorCode;
  constructor(code: ErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

export async function call<K extends CommandName>(command: K, input: CommandInput<K>): Promise<CommandOutput<K>> {
  const response = await window.lagball.request({ requestId: crypto.randomUUID(), command, input });
  if (!response.ok) throw new CommandError(response.error.code, response.error.message);
  return response.output as CommandOutput<K>;
}

export function saveBase64({
  fileName,
  mimeType,
  base64,
}: {
  fileName: string;
  mimeType: string;
  base64: string;
}): void {
  save(fileName, new Blob([Uint8Array.fromBase64(base64)], { type: mimeType }));
}

export async function readBase64(file: File): Promise<string> {
  return new Uint8Array(await file.arrayBuffer()).toBase64();
}

export function saveText(fileName: string, text: string): void {
  save(fileName, new Blob([text], { type: "application/json" }));
}

function save(fileName: string, data: Blob): void {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(data);
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(link.href);
}

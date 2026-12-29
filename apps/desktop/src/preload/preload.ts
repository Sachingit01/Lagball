import type { LagballEvent, Request, Response } from "@lagball/contracts";
import { contextBridge, ipcRenderer } from "electron";

const bridge = {
  request: (message: Request): Promise<Response> => ipcRenderer.invoke("lagball:request", message),
  changeDataFolder: (): Promise<string | null> => ipcRenderer.invoke("lagball:change-data-folder"),
  onEvent(listener: (event: LagballEvent) => void): () => void {
    const relay = (_: unknown, event: LagballEvent) => listener(event);
    ipcRenderer.on("lagball:event", relay);
    return () => ipcRenderer.removeListener("lagball:event", relay);
  },
};
export type LagballBridge = typeof bridge;

contextBridge.exposeInMainWorld("lagball", bridge);

import type { PulseEvent, Request, Response } from "@pulse/contracts";
import { contextBridge, ipcRenderer } from "electron";

const bridge = {
  request: (message: Request): Promise<Response> => ipcRenderer.invoke("pulse:request", message),
  changeDataFolder: (): Promise<string | null> => ipcRenderer.invoke("pulse:change-data-folder"),
  onEvent(listener: (event: PulseEvent) => void): () => void {
    const relay = (_: unknown, event: PulseEvent) => listener(event);
    ipcRenderer.on("pulse:event", relay);
    return () => ipcRenderer.removeListener("pulse:event", relay);
  },
};
export type PulseBridge = typeof bridge;

contextBridge.exposeInMainWorld("pulse", bridge);

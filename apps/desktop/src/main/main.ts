import { existsSync } from "node:fs";
import { join, normalize, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { type Response as EngineResponse, Request } from "@lagball/contracts";
import { app, BrowserWindow, dialog, ipcMain, net, protocol, session } from "electron";
import { dataLocation, setDataLocation } from "./data-location.ts";
import { createEngineHost } from "./engine-host.ts";
import { runSetupEvent } from "./setup-event.ts";

declare const MAIN_WINDOW_VITE_DEV_SERVER_URL: string | undefined;
declare const MAIN_WINDOW_VITE_NAME: string;

const APP_URL = "app://lagball/index.html";
const rendererUrl = MAIN_WINDOW_VITE_DEV_SERVER_URL ?? APP_URL;

runSetupEvent();

// LAGBALL_DATA_DIR lets tests run against a throwaway profile.
if (process.env.LAGBALL_DATA_DIR) app.setPath("userData", process.env.LAGBALL_DATA_DIR);
else {
  // The app was called PULSE up to 0.2.0. Its folder stays in use, so that nobody loses their recordings.
  const former = join(app.getPath("appData"), "PULSE");
  if (existsSync(former)) app.setPath("userData", former);
}

// Two windows on one data folder would fight over the recorder.
if (!app.requestSingleInstanceLock()) app.exit(0);

protocol.registerSchemesAsPrivileged([{ scheme: "app", privileges: { standard: true, secure: true } }]);

// The dev server needs inline scripts and a websocket; the packaged app does not.
const DEV = MAIN_WINDOW_VITE_DEV_SERVER_URL !== undefined;
const CSP = [
  "default-src 'self'",
  `script-src 'self'${DEV ? " 'unsafe-inline'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  `connect-src 'self'${DEV ? " ws:" : ""}`,
  "object-src 'none'",
  "base-uri 'none'",
  "frame-src 'none'",
].join("; ");

function serveRenderer(): void {
  const root = join(__dirname, "../renderer", MAIN_WINDOW_VITE_NAME) + sep;
  protocol.handle("app", async (request) => {
    const file = normalize(join(root, decodeURIComponent(new URL(request.url).pathname)));
    if (!file.startsWith(root)) return new Response("forbidden", { status: 403 });
    const found = await net.fetch(pathToFileURL(file).toString());
    const headers = new Headers(found.headers);
    headers.set("Content-Security-Policy", CSP);
    return new Response(found.body, { status: found.status, headers });
  });
}

function lockDown(window: BrowserWindow): void {
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-navigate", (event) => event.preventDefault());
  // The dev server is plain http, where the header has to be added on the way in.
  session.defaultSession.webRequest.onHeadersReceived((details, done) =>
    done({ responseHeaders: { ...details.responseHeaders, "Content-Security-Policy": [CSP] } }),
  );
  // Writing plain text to the clipboard is what the copy buttons do. Reading it stays forbidden.
  session.defaultSession.setPermissionRequestHandler((_contents, permission, allow) =>
    allow(permission === "clipboard-sanitized-write"),
  );
}

app.whenReady().then(() => {
  serveRenderer();
  const window = new BrowserWindow({
    width: 1366,
    height: 850,
    minWidth: 1024,
    minHeight: 640,
    backgroundColor: "#08080a",
    title: "Lagball",
    autoHideMenuBar: true,
    webPreferences: { preload: join(__dirname, "preload.cjs"), sandbox: true, contextIsolation: true },
  });
  lockDown(window);
  app.on("second-instance", () => {
    if (window.isMinimized()) window.restore();
    window.focus();
  });

  const engine = createEngineHost(join(__dirname, "engine.cjs"), dataLocation(), (event) => {
    if (!window.isDestroyed()) window.webContents.send("lagball:event", event);
  });

  const trusted = (event: Electron.IpcMainInvokeEvent) => {
    if (event.senderFrame !== window.webContents.mainFrame || !event.senderFrame.url.startsWith(rendererUrl)) {
      throw new Error("rejected IPC sender");
    }
  };
  ipcMain.handle("lagball:request", (event, message: unknown): Promise<EngineResponse> => {
    trusted(event);
    return engine.send(Request.parse(message));
  });
  // The path comes from the native dialog only; the renderer cannot supply one.
  ipcMain.handle("lagball:change-data-folder", async (event): Promise<string | null> => {
    trusted(event);
    const picked = await dialog.showOpenDialog(window, {
      title: "Choose the Lagball data folder (existing data is not moved)",
      defaultPath: dataLocation(),
      properties: ["openDirectory", "createDirectory"],
    });
    const folder = picked.filePaths[0];
    if (picked.canceled || !folder) return null;
    setDataLocation(folder);
    app.relaunch();
    app.quit();
    return folder;
  });

  let stopped = false;
  app.on("before-quit", (event) => {
    if (stopped) return;
    event.preventDefault();
    void engine.stop().finally(() => {
      stopped = true;
      app.quit();
    });
  });

  return window.loadURL(rendererUrl);
});

app.on("window-all-closed", () => app.quit());

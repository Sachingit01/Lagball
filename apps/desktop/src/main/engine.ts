// Electron utility process: hosts the engine and relays messages.
import { LagballError } from "@lagball/contracts";
import { createEngine, type Engine } from "@lagball/engine";

const port = process.parentPort;
const dataDir = process.argv[2];
if (!dataDir) throw new Error("engine process needs a data directory");

const engine = createEngine({ dataDir, emit: (event) => port.postMessage({ event }) });

engine.catch(() => {}); // reported per request below

port.on("message", async ({ data }) => {
  let ready: Engine;
  try {
    ready = await engine;
  } catch (error) {
    // Without storage nothing works, but the reason must reach the screen.
    if (data === "shutdown") process.exit(0);
    const { message } = error as Error;
    const code = error instanceof LagballError ? error.code : "internal";
    return port.postMessage({ response: { requestId: data.requestId, ok: false, error: { code, message } } });
  }
  if (data === "shutdown") {
    await ready.shutdown();
    process.exit(0);
  }
  port.postMessage({ response: await ready.handle(data) });
});

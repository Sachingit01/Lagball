// Reads build statistics the user picked: webpack stats, an esbuild metafile, or Rollup output chunks.
import { type BundleView, LagballError, type NetworkRequest } from "@lagball/contracts";
import { z } from "zod";

const size = z.number().nonnegative();
const Esbuild = z.object({
  outputs: z.record(
    z.string(),
    z.object({ bytes: size, inputs: z.record(z.string(), z.object({ bytesInOutput: size })) }),
  ),
});
const WebpackModule = z.object({
  name: z.string().optional(),
  size,
  chunks: z.array(z.union([z.string(), z.number()])).optional(),
});
const Webpack = z.object({
  assets: z.array(z.object({ name: z.string(), size, chunks: z.array(z.union([z.string(), z.number()])).optional() })),
  modules: z.array(WebpackModule),
});
/** An object or array of Rollup or Vite output chunks, as passed to the generateBundle hook. */
const RollupChunk = z.object({
  type: z.literal("chunk"),
  fileName: z.string(),
  code: z.string().optional(),
  modules: z.record(z.string(), z.object({ renderedLength: size })),
});

/** The part after the last node_modules/, or null for the project's own files. */
export function packageName(module: string): string | null {
  const at = module.lastIndexOf("node_modules/");
  if (at < 0) return null;
  const [first = "", second = ""] = module.slice(at + "node_modules/".length).split("/");
  return first.startsWith("@") ? `${first}/${second}` : first || null;
}

type Chunk = { name: string; bytes: number; modules: { name: string; bytes: number }[] };

function parse(stats: unknown): { format: BundleView["format"]; chunks: Chunk[] } | null {
  const esbuild = Esbuild.safeParse(stats);
  if (esbuild.success) {
    const chunks = Object.entries(esbuild.data.outputs).map(([name, output]) => ({
      name,
      bytes: output.bytes,
      modules: Object.entries(output.inputs).map(([module, i]) => ({ name: module, bytes: i.bytesInOutput })),
    }));
    return { format: "esbuild", chunks };
  }
  const webpack = Webpack.safeParse(stats);
  if (webpack.success) {
    const chunks = webpack.data.assets.map((asset) => ({
      name: asset.name,
      bytes: asset.size,
      modules: webpack.data.modules
        .filter((m) => m.chunks?.some((id) => asset.chunks?.includes(id)))
        .map((m) => ({ name: m.name ?? "(unnamed)", bytes: m.size })),
    }));
    return { format: "webpack", chunks };
  }
  const values = typeof stats === "object" && stats !== null ? Object.values(stats) : [];
  const rollup = values.flatMap((v) => RollupChunk.safeParse(v).data ?? []);
  if (!rollup.length) return null;
  const chunks = rollup.map((chunk) => {
    const modules = Object.entries(chunk.modules).map(([name, m]) => ({ name, bytes: m.renderedLength }));
    return {
      name: chunk.fileName,
      bytes: chunk.code === undefined ? modules.reduce((n, m) => n + m.bytes, 0) : Buffer.byteLength(chunk.code),
      modules,
    };
  });
  return { format: "rollup", chunks };
}

export function analyzeBundle(json: string, requests: readonly NetworkRequest[]): BundleView {
  let stats: unknown;
  try {
    stats = JSON.parse(json);
  } catch (cause) {
    throw new LagballError("invalid_input", "Build statistics are not valid JSON", { cause });
  }
  const parsed = parse(stats);
  if (!parsed) {
    throw new LagballError("invalid_input", "Expected webpack stats, an esbuild metafile or Rollup output chunks");
  }
  const fileName = (path: string) => path.split(/[?#]/)[0]?.split("/").at(-1) ?? path;
  const observed = new Map(requests.map((r) => [fileName(r.url), r]));
  return {
    format: parsed.format,
    chunks: parsed.chunks
      .filter((chunk) => !chunk.name.endsWith(".map"))
      .sort((a, b) => b.bytes - a.bytes)
      .slice(0, 500)
      .map((chunk) => ({
        name: chunk.name,
        bytes: chunk.bytes,
        modules: chunk.modules
          .sort((a, b) => b.bytes - a.bytes)
          .slice(0, 2000)
          .map((m) => ({ ...m, package: packageName(m.name) })),
        observedUrl: observed.get(fileName(chunk.name))?.url ?? null,
        observedTransferBytes: observed.get(fileName(chunk.name))?.encodedBytes ?? null,
      })),
  };
}

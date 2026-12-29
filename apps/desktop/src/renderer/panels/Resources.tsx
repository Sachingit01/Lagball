import { type Tile, treemap } from "@lagball/analysis";
import type { BundleView, NetworkRequest, PageResources, ResourceReport } from "@lagball/contracts";
import { useState } from "react";
import { call } from "../api.ts";
import { FixWithAi } from "../shell/AiFix.tsx";
import { useStore } from "../store.ts";
import { bytes, DataTable, FilePicker, Heading, keyed, ms, Note, Panel, SessionData } from "../ui.tsx";
import { Badge, Bar, Breakdown, Card, Stat, Stats } from "../viz.tsx";

const WIDTH = 900;
const HEIGHT = 260;

function Treemap({ chunk }: { chunk: BundleView["chunks"][number] }) {
  const tiles: Tile[] = treemap(chunk.modules.slice(0, 150), WIDTH, HEIGHT);
  return (
    <svg
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      className="w-full"
      role="img"
      aria-label={`Modules of ${chunk.name} by size`}
    >
      {keyed(tiles, (t) => t.name).map(({ key, item: t }) => (
        <g key={key}>
          <title>{`${t.name}: ${bytes(t.bytes)}`}</title>
          <rect
            x={t.x}
            y={t.y}
            width={t.width}
            height={t.height}
            fill={t.name.includes("node_modules") ? "var(--network)" : "var(--accent)"}
            fillOpacity="0.25"
            stroke="var(--base)"
            strokeWidth="2"
            rx="4"
          />
          {t.width > 90 && t.height > 16 && (
            <text x={t.x + 4} y={t.y + 13} fontSize="11" fill="var(--text)">
              {(t.name.split("/").at(-1) ?? "").slice(0, Math.floor(t.width / 7))}
            </text>
          )}
        </g>
      ))}
    </svg>
  );
}

function Bundle({ sessionId }: { sessionId: string }) {
  const report = useStore((s) => s.report);
  const [bundle, setBundle] = useState<BundleView | null>(null);
  const [index, setIndex] = useState(0);
  const chunk = bundle?.chunks[index];
  const load = async (file: File) => {
    try {
      setBundle(await call("bundles.analyze", { sessionId, stats: await file.text() }));
      setIndex(0);
    } catch (error) {
      report(error);
    }
  };
  const packages = new Map<string, number>();
  for (const m of chunk?.modules ?? []) {
    packages.set(m.package ?? "(own code)", (packages.get(m.package ?? "(own code)") ?? 0) + m.bytes);
  }
  return (
    <>
      <Heading>Bundle contents</Heading>
      <Note>
        A recording cannot tell which packages are in a bundle. Pick build statistics of the same build: webpack stats,
        an esbuild metafile, or Rollup or Vite output chunks as JSON.
      </Note>
      <div className="px-4">
        <FilePicker label="Build statistics" accept=".json" onPick={(file) => void load(file)} />
      </div>
      {bundle && (
        <DataTable
          label="Chunks"
          heads={["Chunk", "Built size", "Observed transfer", "Observed as"]}
          rows={bundle.chunks.map((c, i) => ({
            key: c.name,
            selected: i === index,
            cells: [
              <button key="pick" type="button" aria-pressed={i === index} onClick={() => setIndex(i)}>
                {c.name}
              </button>,
              bytes(c.bytes),
              bytes(c.observedTransferBytes),
              c.observedUrl ?? "not requested in this session",
            ],
          }))}
        />
      )}
      {chunk && chunk.modules.length > 0 && (
        <div className="p-4">
          <Treemap chunk={chunk} />
          <DataTable
            label="Packages in the chunk"
            heads={["Package", "Size in the chunk"]}
            rows={[...packages]
              .sort((a, b) => b[1] - a[1])
              .map(([name, size]) => ({ key: name, cells: [name, bytes(size)] }))}
          />
        </div>
      )}
      {chunk && chunk.modules.length === 0 && <Note>The statistics list no modules for this file.</Note>}
    </>
  );
}

function Images({
  page,
  requests,
  lcpUrl,
}: {
  page: PageResources;
  requests: readonly NetworkRequest[];
  lcpUrl: unknown;
}) {
  const byUrl = new Map(requests.map((r) => [r.url, r]));
  return (
    <DataTable
      label="Images"
      heads={["Image", "Type", "Transferred", "File size", "Shown at", "Pixels beyond need (estimate)", "Loading"]}
      empty="No image element."
      rows={keyed(page.images, (i) => i.url).map(({ key, item: i }) => {
        const request = byUrl.get(i.url);
        const natural = i.naturalWidth * i.naturalHeight;
        const needed = i.width * i.height * page.dpr ** 2;
        return {
          key,
          cells: [
            <span key="url" className="mono break-all">
              {i.url}
              {i.url === lcpUrl ? " (LCP element)" : ""}
            </span>,
            request?.mimeType ?? "unknown",
            request?.cache ?? bytes(request?.encodedBytes),
            natural ? `${i.naturalWidth}x${i.naturalHeight}` : "not loaded",
            `${Math.round(i.width)}x${Math.round(i.height)}${i.inViewport ? "" : ", outside the viewport"}`,
            natural && needed && !request?.mimeType?.includes("svg")
              ? `${Math.max(0, Math.round((1 - needed / natural) * 100))}%`
              : "n/a",
            `${i.loading}, priority ${i.fetchPriority}${i.responsive ? ", responsive" : ""}`,
          ],
        };
      })}
    />
  );
}

function PageDetails({
  page,
  requests,
  lcpUrl,
}: {
  page: PageResources;
  requests: readonly NetworkRequest[];
  lcpUrl: unknown;
}) {
  const { dom } = page;
  const fonts = requests.filter((r) => r.type === "Font");
  return (
    <>
      <Heading>Document at the end of the recording</Heading>
      <Stats>
        <Stat label="Elements" value={dom.elements.toLocaleString()} />
        <Stat label="Depth" value={dom.maxDepth} />
        <Stat
          label="Most children of one element"
          value={dom.maxChildren}
          hint={<span className="mono break-all">{dom.maxChildrenAt}</span>}
        />
        <Stat label="Frames" value={dom.frames} hint="Their content is not counted" />
      </Stats>
      <Note>A large document is a sign of complexity, not proof of slowness.</Note>
      <DataTable
        label="Largest subtrees"
        heads={["Subtree", "Depth", "Elements", "Share", "Children"]}
        rows={keyed(dom.subtrees, (s) => s.path).map(({ key, item: s }) => ({
          key,
          cells: [
            <span key="path" className="mono break-all">
              {s.path}
            </span>,
            s.depth,
            s.elements,
            <Bar key="share" value={s.elements} max={dom.elements}>
              {`${Math.round((s.elements / Math.max(1, dom.elements)) * 100)}%`}
            </Bar>,
            s.children,
          ],
        }))}
      />
      <Heading>Images</Heading>
      <Images page={page} requests={requests} lcpUrl={lcpUrl} />
      <Heading>Fonts</Heading>
      <Note>
        {fonts.length} font file(s) requested, {bytes(fonts.reduce((n, f) => n + (f.encodedBytes ?? 0), 0))}{" "}
        transferred. Which characters used a font is not measured.
      </Note>
      <DataTable
        label="Fonts"
        heads={["Family", "Weight", "Style", "font-display", "Status"]}
        empty="No font face is declared."
        rows={keyed(page.fonts, (f) => `${f.family}${f.weight}${f.style}`).map(({ key, item: f }) => ({
          key,
          cells: [f.family, f.weight, f.style, f.display, f.status],
        }))}
      />
      <Heading>Preloads</Heading>
      <DataTable
        label="Preloads"
        heads={["URL", "As"]}
        empty="No preload link."
        rows={keyed(page.preloads, (p) => p.url).map(({ key, item: p }) => ({ key, cells: [p.url, p.as] }))}
      />
    </>
  );
}

function Parties({ report }: { report: ResourceReport }) {
  const heaviest = Math.max(0, ...report.parties.map((p) => p.transferBytes));
  const sum = (firstParty: boolean) =>
    report.parties.filter((p) => p.firstParty === firstParty).reduce((n, p) => n + p.transferBytes, 0);
  return (
    <>
      <Card className="m-4 mb-0" title="Who the page loads from">
        <Breakdown
          label="Transferred by party"
          format={bytes}
          parts={[
            { label: "First party", value: sum(true), token: "network" },
            { label: "Third parties", value: sum(false), token: "scripting" },
          ]}
        />
      </Card>
      <Heading>First and third parties</Heading>
      <DataTable
        label="Parties"
        heads={["Domain", "Party", "Requests", "Failed", "Transferred", "Decoded", "Sampled CPU"]}
        empty="No requests."
        rows={report.parties.map((p) => ({
          key: `${p.firstParty}${p.domain}`,
          cells: [
            p.domain || "(no host)",
            <Badge key="party" tone={p.firstParty ? "accent" : "muted"} icon={false}>
              {p.firstParty ? "first" : "third"}
            </Badge>,
            p.requests,
            p.failed,
            <Bar key="size" value={p.transferBytes} max={heaviest}>
              {bytes(p.transferBytes)}
            </Bar>,
            bytes(p.decodedBytes),
            p.cpuSelfMs === null ? "needs a CPU recording" : ms(p.cpuSelfMs),
          ],
        }))}
      />
      <Note>
        {report.unattributedCpuMs !== null &&
          `${ms(report.unattributedCpuMs)} of sampled time belongs to no URL (browser work, idle or inline code). `}
        First party means the recorded host and the domains listed in Settings.
      </Note>
    </>
  );
}

export function Resources() {
  return (
    <Panel view="resources" actions={<FixWithAi view="resources" />}>
      <SessionData
        empty=""
        load={async (sessionId) => {
          const [report, requests, telemetry] = await Promise.all([
            call("resources.get", { sessionId }),
            call("network.list", { sessionId }),
            call("telemetry.get", { sessionId }),
          ]);
          return { report, requests, lcpUrl: telemetry?.vitals.find((v) => v.name === "LCP")?.attribution.url };
        }}
      >
        {({ report, requests, lcpUrl }, sessionId) => (
          <div key={sessionId}>
            <Parties report={report} />
            {report.page ? (
              <PageDetails page={report.page} requests={requests} lcpUrl={lcpUrl} />
            ) : (
              <Note>No document details: this session is an audit, an older recording, or its page was gone.</Note>
            )}
            <Bundle sessionId={sessionId} />
          </div>
        )}
      </SessionData>
    </Panel>
  );
}

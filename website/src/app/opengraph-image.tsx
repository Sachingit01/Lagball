import { readFileSync } from "node:fs";
import { ImageResponse } from "next/og";
import { site } from "@/config/site";
import { FIXTURE_REQUESTS, FIXTURE_TOTAL_MS } from "@/content/fixture";

export const alt = site.title;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const ICON = `data:image/svg+xml;base64,${readFileSync("src/app/icon.svg").toString("base64")}`;

/** The sharing image: the headline above the waterfall of the test page. */
export default function OpenGraphImage() {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        background: "#0d0d10",
        color: "#f0f0f6",
        padding: 72,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 18, fontSize: 34 }}>
        {/* biome-ignore lint/performance/noImgElement: this is drawn into a picture, not into a page */}
        <img alt="" width="56" height="56" src={ICON} />
        Lagball
      </div>
      <div style={{ display: "flex", fontSize: 92, letterSpacing: -4, lineHeight: 1 }}>
        Understand every millisecond.
      </div>
      <div style={{ height: 4, width: "100%", backgroundImage: "linear-gradient(90deg, #35d0e0, #8f7bff, #ff8fb4)" }} />
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {FIXTURE_REQUESTS.map((r) => (
          <div
            key={`${r.path}${r.startMs}`}
            style={{
              height: 10,
              marginLeft: (r.startMs / FIXTURE_TOTAL_MS) * 1040,
              width: Math.max(4, (r.durationMs / FIXTURE_TOTAL_MS) * 1040),
              background: r.failed ? "#ff7580" : "#8f7bff",
            }}
          />
        ))}
      </div>
    </div>,
    size,
  );
}

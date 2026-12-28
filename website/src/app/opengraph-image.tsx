import { ImageResponse } from "next/og";
import { site } from "@/config/site";
import { FIXTURE_REQUESTS, FIXTURE_TOTAL_MS } from "@/content/fixture";

export const alt = site.title;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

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
        background: "#101319",
        color: "#eceff5",
        padding: 72,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 18, fontSize: 34 }}>
        <svg width="62" height="45" viewBox="0 0 104 76" fill="none" aria-hidden="true">
          <path d="M5 43h22L39 7l22 66 14-42 6 12h18" stroke="#3fd6b3" strokeWidth="9" />
        </svg>
        PULSE
      </div>
      <div style={{ display: "flex", fontSize: 92, letterSpacing: -4, lineHeight: 1 }}>
        Understand every millisecond.
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {FIXTURE_REQUESTS.map((r) => (
          <div
            key={`${r.path}${r.startMs}`}
            style={{
              height: 10,
              marginLeft: (r.startMs / FIXTURE_TOTAL_MS) * 1040,
              width: Math.max(4, (r.durationMs / FIXTURE_TOTAL_MS) * 1040),
              background: r.failed ? "#ff7575" : "#3fd6b3",
            }}
          />
        ))}
      </div>
    </div>,
    size,
  );
}

// Two areas with a divider that is moved by mouse or by arrow keys.
import { type ReactNode, useRef } from "react";

const LIMIT = [0.2, 0.8] as const;
const clamp = (share: number) => Math.min(LIMIT[1], Math.max(LIMIT[0], share));

export function Split({
  label,
  share,
  onShare,
  stacked = false,
  first,
  second,
}: {
  /** What the divider changes, such as "Size of the page". */
  label: string;
  /** Part of the space that the first area has. */
  share: number;
  onShare: (share: number) => void;
  stacked?: boolean;
  first: ReactNode;
  /** Without it the first area has all the space. */
  second: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const move = (event: React.PointerEvent) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const area = box.current?.getBoundingClientRect();
    if (!area) return;
    onShare(clamp(stacked ? (event.clientY - area.top) / area.height : (event.clientX - area.left) / area.width));
  };
  return (
    <div ref={box} className={`flex h-full min-h-0 min-w-0 ${stacked ? "flex-col" : ""}`}>
      <div className="min-h-0 min-w-0 overflow-hidden" style={{ flex: second ? `${share} 1 0` : "1 1 0" }}>
        {first}
      </div>
      {second && (
        <>
          {/* biome-ignore lint/a11y/useSemanticElements: a rule cannot be moved */}
          <div
            role="separator"
            aria-label={label}
            aria-orientation={stacked ? "horizontal" : "vertical"}
            aria-valuenow={Math.round(share * 100)}
            aria-valuemin={LIMIT[0] * 100}
            aria-valuemax={LIMIT[1] * 100}
            tabIndex={0}
            className="divider"
            onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
            onPointerMove={move}
            onKeyDown={(e) => {
              const step = { ArrowLeft: -0.03, ArrowUp: -0.03, ArrowRight: 0.03, ArrowDown: 0.03 }[e.key];
              if (!step) return;
              e.preventDefault();
              onShare(clamp(share + step));
            }}
          />
          <div className="min-h-0 min-w-0 overflow-hidden" style={{ flex: `${1 - share} 1 0` }}>
            {second}
          </div>
        </>
      )}
    </div>
  );
}

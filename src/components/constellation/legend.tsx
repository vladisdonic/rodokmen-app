import { C } from "./theme";

const LINES = [
  { label: "rodičia", draw: <path d="M2 6H26" stroke={C.parent} strokeWidth="1.4" /> },
  {
    label: "manželstvo",
    draw: (
      <>
        <path d="M2 6H26" stroke={C.spouse} strokeWidth="4.5" strokeLinecap="round" />
        <path d="M2 6H26" stroke={C.panel} strokeWidth="1.6" />
      </>
    ),
  },
  { label: "deti", draw: <path d="M3 6H26" stroke={C.child} strokeWidth="2" strokeLinecap="round" strokeDasharray="0.1 6" /> },
  { label: "súrodenci", draw: <path d="M2 6H26" stroke={C.ink3} strokeDasharray="5 5" /> },
];

const STATES = [
  { label: "žije", draw: <circle cx="5" cy="5" r="4" fill={C.ink} /> },
  { label: "zosnulý", draw: <circle cx="5" cy="5" r="3.5" fill="none" stroke={C.ink} strokeWidth="1.5" /> },
  {
    label: "chýbajú údaje",
    draw: <circle cx="5" cy="5" r="3.5" fill="none" stroke={C.ink} strokeWidth="1.2" strokeDasharray="2 2" />,
  },
];

export function Legend({ compact = false, className = "" }: { compact?: boolean; className?: string }) {
  return (
    <div
      aria-label="Legenda"
      className={
        compact
          ? `flex flex-wrap gap-x-3 gap-y-1 rounded-2xl bg-night/80 px-2.5 py-1 text-[11px] text-ink-2 backdrop-blur-sm ${className}`
          : `flex flex-wrap gap-x-4 gap-y-2 rounded-control border border-edge-2 bg-panel px-3.5 py-2.5 text-xs text-ink-2 ${className}`
      }
    >
      {LINES.map((item) => (
        <span key={item.label} className="flex items-center gap-1.5">
          <svg width={compact ? 20 : 28} height="12" viewBox="0 0 28 12" aria-hidden="true">
            {item.draw}
          </svg>
          {item.label}
        </span>
      ))}
      {!compact &&
        STATES.map((item) => (
          <span key={item.label} className="flex items-center gap-1.5">
            <svg width="10" height="10" aria-hidden="true">
              {item.draw}
            </svg>
            {item.label}
          </span>
        ))}
    </div>
  );
}

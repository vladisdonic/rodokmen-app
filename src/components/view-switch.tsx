"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";

const VIEWS = [
  { href: "/", label: "Súhvezdie" },
  { href: "/strom", label: "Strom" },
  { href: "/cas", label: "Časová os" },
] as const;

function Views({ compact = false, stred }: { compact?: boolean; stred: string | null }) {
  const pathname = usePathname();
  // Na mobile prepínač len na pohľadoch rodu – inde by zaberal miesto bez aktívnej voľby.
  if (compact && !VIEWS.some((view) => view.href === pathname)) return null;

  return (
    <nav
      aria-label="Pohľady"
      className={
        compact
          ? "grid grid-cols-3 gap-0.5 rounded-full border border-edge-2 bg-panel p-1"
          : "flex gap-0.5 rounded-full border border-edge-2 bg-panel p-1"
      }
    >
      {VIEWS.map((view) => {
        const active = pathname === view.href;
        const href = stred && view.href !== "/cas" ? `${view.href}?stred=${stred}` : view.href;
        return (
          <Link
            key={view.href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={[
              "flex items-center justify-center rounded-full font-medium transition-colors duration-200",
              compact ? "min-h-9 text-[13px]" : "px-4 py-2 text-sm",
              active ? "bg-ink text-night" : "text-ink-2 hover:text-ink",
            ].join(" ")}
          >
            {view.label}
          </Link>
        );
      })}
    </nav>
  );
}

/** Stred sa prenáša medzi súhvezdím a stromom, aby prepnutie pohľadu nestratilo kontext. */
export function ViewSwitch({ compact }: { compact?: boolean }) {
  const searchParams = useSearchParams();
  return <Views compact={compact} stred={searchParams.get("stred")} />;
}

export function ViewSwitchFallback({ compact }: { compact?: boolean }) {
  return <Views compact={compact} stred={null} />;
}

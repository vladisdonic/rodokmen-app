"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Plus } from "lucide-react";

function AddButton({ href, compact }: { href: string; compact: boolean }) {
  if (compact) {
    return (
      <Link href={href} aria-label="Pridať príbuzného" className="flex size-11 items-center justify-center rounded-full border border-edge-2 bg-panel">
        <Plus size={18} strokeWidth={1.6} aria-hidden="true" />
      </Link>
    );
  }
  return (
    <Link href={href} className="flex min-h-9 items-center gap-1.5 rounded-full border border-edge-2 px-3 text-sm text-ink-2 hover:border-edge-3 hover:text-ink">
      <Plus size={15} strokeWidth={1.8} aria-hidden="true" />
      Pridať
    </Link>
  );
}

/**
 * „+ Pridať“ v hlavičke: k osobe na profile, k osobe v strede súhvezdia/stromu,
 * inak k tomu, kto sa pozerá (/pridat bez ?k).
 */
export function AddRelativeLink({ compact = false }: { compact?: boolean }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const profile = pathname.match(/^\/osoba\/(\d+)/)?.[1];
  const center = pathname === "/" || pathname === "/strom" ? searchParams.get("stred") : null;
  const anchor = profile ?? center;
  return <AddButton href={anchor ? `/pridat?k=${anchor}` : "/pridat"} compact={compact} />;
}

/** Pre Suspense fallback (bez useSearchParams): vždy k tomu, kto sa pozerá. */
export function AddRelativeLinkFallback({ compact = false }: { compact?: boolean }) {
  return <AddButton href="/pridat" compact={compact} />;
}

import { Suspense } from "react";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { Logo } from "./logo";
import { ViewSwitch, ViewSwitchFallback } from "./view-switch";
import { AddRelativeLink, AddRelativeLinkFallback } from "./add-relative-link";
import { SearchButton, SearchField } from "./search";
import type { SearchItem } from "@/lib/search";

export type HeaderViewer = { id: number; name: string; initials: string } | null;

export function SiteHeader({ viewer, searchItems }: { viewer: HeaderViewer; searchItems: SearchItem[] }) {
  const viewerLabel = viewer ? `Pozeráte sa ako ${viewer.name}, zmeniť` : "Vybrať, kto ste";

  return (
    <>
      <header className="hidden min-h-16 flex-wrap print:hidden items-center gap-x-6 gap-y-4 border-b border-edge px-6 py-2.5 md:flex">
        <Logo />
        <Suspense fallback={<ViewSwitchFallback />}>
          <ViewSwitch />
        </Suspense>
        <SearchField items={searchItems} />
        <div className="ml-auto flex items-center gap-5">
          <Suspense fallback={<AddRelativeLinkFallback />}>
            <AddRelativeLink />
          </Suspense>
          <Link href="/galeria" className="text-sm text-ink-2 hover:text-ink">
            Fotky a videá
          </Link>
          <Link href="/dokumenty" className="text-sm text-ink-2 hover:text-ink">
            Dokumenty
          </Link>
          <Link href="/navod" className="text-sm text-ink-2 hover:text-ink">
            Návod
          </Link>
          <Link
            href="/kto-ste"
            aria-label={viewerLabel}
            className="flex min-h-11 items-center gap-2 rounded-full border border-edge-2 bg-panel pr-3 pl-1 text-[13px] hover:border-edge-3"
          >
            <span className="flex size-[34px] items-center justify-center rounded-full bg-accent font-serif text-[15px] text-night">
              {viewer?.initials ?? "?"}
            </span>
            <span className="flex flex-col leading-[1.15]">
              <span className="text-[11px] text-ink-3">Pozeráte sa ako</span>
              <span>{viewer?.name ?? "nevybraté"}</span>
            </span>
            <ChevronDown size={14} strokeWidth={2} className="text-ink-3" aria-hidden="true" />
          </Link>
        </div>
      </header>

      <header className="flex flex-col gap-0 pt-(--safe-t) md:hidden print:hidden">
        <div className="flex h-[60px] items-center justify-between px-4 py-2">
          <Logo />
          <div className="flex gap-2">
            <SearchButton items={searchItems} />
            <Suspense fallback={<AddRelativeLinkFallback compact />}>
              <AddRelativeLink compact />
            </Suspense>
            <Link
              href="/kto-ste"
              aria-label={viewerLabel}
              className="flex size-11 items-center justify-center rounded-full border-2 border-accent bg-raised font-serif text-base"
            >
              {viewer?.initials ?? "?"}
            </Link>
          </div>
        </div>
        <div className="px-4">
          <Suspense fallback={<ViewSwitchFallback compact />}>
            <ViewSwitch compact />
          </Suspense>
        </div>
      </header>
    </>
  );
}

"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookOpen, FileText, Image as ImageIcon } from "lucide-react";
import { LogoMark } from "./logo";

const TABS = [
  // Rovnaké položky ako v desktopovej hlavičke; časová os a mapa sú pohľady rodu (prepínač pod hlavičkou).
  { href: "/", label: "Rod", match: ["/", "/strom", "/cas", "/osoba", "/pridat"], icon: <LogoMark /> },
  { href: "/galeria", label: "Fotky a videá", match: ["/galeria"], icon: <ImageIcon size={22} strokeWidth={1.6} /> },
  { href: "/dokumenty", label: "Dokumenty", match: ["/dokumenty"], icon: <FileText size={22} strokeWidth={1.6} /> },
  { href: "/navod", label: "Návod", match: ["/navod"], icon: <BookOpen size={22} strokeWidth={1.6} /> },
];

export function TabBar() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Hlavná navigácia"
      className="fixed inset-x-0 bottom-0 z-30 grid h-(--tab-bar-h) print:hidden grid-cols-4 border-t border-edge bg-night px-2 pt-1.5 pb-[calc(14px+var(--safe-b))] text-[11px] md:hidden"
    >
      {TABS.map((tab) => {
        const active = tab.match.some((path) =>
          path === "/" ? pathname === "/" : pathname === path || pathname.startsWith(`${path}/`),
        );
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={active ? "page" : undefined}
            className={`flex flex-col items-center justify-center gap-1 ${active ? "text-accent" : "text-ink-3"}`}
          >
            {tab.icon}
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}

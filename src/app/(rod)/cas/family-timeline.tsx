"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useReducedMotion } from "motion/react";
import { Pause, Play } from "lucide-react";
import { eventAt, lifeBars, migrationRoutes, storyEvents, storyPeople, type Scope } from "@/lib/family-story";
import { indexFamily, type FamilyGraph } from "@/lib/family";
import { displayName } from "@/lib/people";
import { MigrationMap } from "./migration-map";

const FROM = 1860;
const TO = new Date().getFullYear();
const PLAY_SECONDS = 24;
const LABEL_BEFORE_FROM = 1995;
/** Stĺpec mien ostáva pri vodorovnom posúvaní osi na mieste; tieň zakryje aj odsadenie pred ním a medzeru za ním. */
const STICKY_LABEL = "sticky left-0 z-[1] self-stretch bg-panel-deep shadow-[-16px_0_0_var(--color-panel-deep),16px_0_0_var(--color-panel-deep)]";

const PERIODS = [
  { from: 1914, to: 1918, label: "1. sv. vojna" },
  { from: 1939, to: 1945, label: "2. sv. vojna" },
  { from: 1989, to: 1989, label: "1989" },
  { from: 1993, to: 1993, label: "1993 · vznik SR" },
];

const position = (year: number) => `${((Math.min(Math.max(year, FROM), TO) - FROM) / (TO - FROM)) * 100}%`;
const width = (from: number, to: number) => `${((Math.min(to, TO) - Math.max(from, FROM)) / (TO - FROM)) * 100}%`;

export function FamilyTimeline({ graph, viewerId }: { graph: FamilyGraph; viewerId: number }) {
  const index = useMemo(() => indexFamily(graph), [graph]);
  const reduceMotion = useReducedMotion();
  const [scope, setScope] = useState<Scope>("direct");
  const [year, setYear] = useState(1945);
  const [playing, setPlaying] = useState(false);

  const ids = useMemo(() => storyPeople(index, viewerId, scope), [index, viewerId, scope]);
  const bars = useMemo(() => lifeBars(index, ids, TO), [index, ids]);
  const events = useMemo(() => storyEvents(index, ids), [index, ids]);
  const routes = useMemo(() => migrationRoutes(index, events, viewerId, scope === "all" ? 6 : 4), [index, events, viewerId, scope]);
  const current = eventAt(events, year);

  // „Prehrať príbeh rodu“: rok plynie od začiatku, riadi os, mapu aj nadpis.
  const yearRef = useRef(year);
  const frame = useRef<number | null>(null);
  const changeYear = (value: number) => {
    yearRef.current = value;
    setYear(value);
  };
  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    const step = (now: number) => {
      yearRef.current = Math.min(TO, yearRef.current + ((now - last) / 1000) * ((TO - FROM) / PLAY_SECONDS));
      last = now;
      setYear(yearRef.current);
      if (yearRef.current >= TO) {
        setPlaying(false);
        return;
      }
      frame.current = requestAnimationFrame(step);
    };
    frame.current = requestAnimationFrame(step);
    return () => {
      if (frame.current) cancelAnimationFrame(frame.current);
    };
  }, [playing]);

  const shownYear = Math.floor(year);
  const ticks = Array.from({ length: Math.floor((TO - FROM) / 20) + 1 }, (_, step) => FROM + step * 20);

  // Na mobile časová os (nadpis stránky) prvá, mapa ciest pod ňou.
  return (
    <div className="flex flex-1 flex-col lg:flex-row lg:flex-wrap">
      <section aria-label="Časová os životov" className="flex min-w-0 flex-[999_1_720px] flex-col gap-3.5 px-4 py-5 md:px-6 md:py-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div aria-live="polite">
            <p className="text-xs tracking-[0.08em] text-ink-3 uppercase">Rok {shownYear}</p>
            <h1 className="mt-1 font-serif text-[28px] leading-[1.1] md:text-[34px]">
              {current ? (
                <>
                  {current.text}
                  {current.placeText && <span className="text-ink-3"> · {current.placeText}</span>}
                </>
              ) : (
                "Príbeh rodu v čase"
              )}
            </h1>
          </div>
          <div role="group" aria-label="Rozsah" className="flex gap-1.5 text-xs">
            {(
              [
                ["direct", "Priama línia"],
                ["all", "Celý rod"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-pressed={scope === id}
                onClick={() => setScope(id)}
                className={`h-8 rounded-lg px-3 ${scope === id ? "border border-edge-3 bg-edge-2 text-ink" : "border border-edge-2 text-ink-2"}`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="relative overflow-x-auto rounded-2xl border border-edge bg-panel-deep p-3 md:px-4">
          <div className="relative min-w-[640px]">
            <div className="pointer-events-none absolute inset-y-0 right-0 left-[116px] md:left-[176px]" aria-hidden="true">
              {PERIODS.map((period) =>
                period.from === period.to ? (
                  <div key={period.label} className="absolute inset-y-0 w-px bg-edge-2" style={{ left: position(period.from) }} />
                ) : (
                  <div key={period.label} className="absolute inset-y-0 bg-[#151D33]" style={{ left: position(period.from), width: width(period.from, period.to) }} />
                ),
              )}
              <div className="absolute inset-y-0 w-0.5 bg-accent" style={{ left: position(year) }} />
            </div>

            <div className="relative mb-1.5 grid grid-cols-[100px_minmax(0,1fr)] gap-x-4 md:grid-cols-[160px_minmax(0,1fr)]">
              <span className={STICKY_LABEL} />
              <div className="relative h-4 text-[11px] text-ink-3">
                {ticks.map((tick) => (
                  <span key={tick} className={`absolute ${tick === FROM ? "" : "-translate-x-1/2"}`} style={{ left: position(tick) }}>
                    {tick}
                  </span>
                ))}
              </div>
            </div>

            {bars.map((bar) => {
              const person = index.byId.get(bar.id)!;
              const isViewer = bar.id === viewerId;
              const future = bar.start > year;
              const fill = isViewer ? "bg-accent" : bar.alive ? "bg-parent/80" : "bg-edge-3";
              const outline = bar.fuzzyStart || bar.openEnd ? "border border-dashed border-ink-3 bg-transparent" : fill;
              return (
                <div
                  key={bar.id}
                  className={`relative grid h-[30px] grid-cols-[100px_minmax(0,1fr)] items-center gap-x-4 transition-opacity duration-300 md:grid-cols-[160px_minmax(0,1fr)] ${future ? "opacity-30" : ""}`}
                >
                  <Link href={`/osoba/${bar.id}`} className={`${STICKY_LABEL} truncate text-[13px] leading-[30px] hover:underline ${isViewer ? "text-accent" : "text-ink"}`}>
                    {displayName(person)}
                  </Link>
                  <div className="relative h-[30px]">
                    <div
                      className={`absolute top-[9px] h-3 rounded-full ${outline}`}
                      style={{ left: position(bar.start), width: width(bar.start, bar.end) }}
                      title={bar.label}
                    />
                    {bar.weddings.map((wedding) => (
                      <span
                        key={wedding}
                        className="absolute top-[8px] size-3.5 -translate-x-1/2 rounded-full border-2 border-spouse bg-night"
                        style={{ left: position(wedding) }}
                        title={`sobáš ${wedding}`}
                      />
                    ))}
                    {bar.label &&
                      // Pri pásoch až po dnešok by text vyšiel z osi – vtedy je pred začiatkom pásu.
                      (bar.end > LABEL_BEFORE_FROM ? (
                        <span className="absolute top-[7px] -translate-x-full pr-2 text-[11px] whitespace-nowrap text-ink-3" style={{ left: position(bar.start) }}>
                          {bar.label}
                        </span>
                      ) : (
                        <span className="absolute top-[7px] pl-2 text-[11px] whitespace-nowrap text-ink-3" style={{ left: position(bar.end) }}>
                          {bar.label}
                        </span>
                      ))}
                  </div>
                </div>
              );
            })}

            <div className="relative mt-3 grid grid-cols-[100px_minmax(0,1fr)] gap-x-4 md:grid-cols-[160px_minmax(0,1fr)]">
              <span className={STICKY_LABEL} />
              <div className="relative h-8 text-[11px] text-ink-3">
                {PERIODS.map((period, order) => (
                  <span key={period.label} className="absolute whitespace-nowrap" style={{ left: position(period.from), top: order % 2 ? 16 : 0 }}>
                    {period.label}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <button
            type="button"
            onClick={() => {
              // Bez animácií (prefers-reduced-motion) rovno koniec príbehu.
              if (reduceMotion) return changeYear(TO);
              if (!playing && year >= TO - 1) changeYear(FROM);
              setPlaying((value) => !value);
            }}
            className="flex h-11 items-center gap-2.5 rounded-control bg-accent px-[18px] text-sm font-semibold text-night"
          >
            {playing ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
            {playing ? "Zastaviť" : "Prehrať príbeh rodu"}
          </button>
          <label className="flex flex-[1_1_300px] items-center gap-3 text-[13px] text-ink-3">
            {FROM}
            <span className="sr-only">Rok na časovej osi</span>
            <input
              type="range"
              min={FROM}
              max={TO}
              value={shownYear}
              onChange={(event) => {
                setPlaying(false);
                changeYear(Number(event.target.value));
              }}
              className="flex-1 accent-accent"
            />
            {TO}
          </label>
        </div>
      </section>

      <MigrationMap routes={routes} year={year} />
    </div>
  );
}

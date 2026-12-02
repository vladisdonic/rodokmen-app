"use client";

import { useMemo } from "react";
import { familyNameGenitive, type Route } from "@/lib/family-story";
import { REGIONS, type Place } from "@/lib/places";

const WIDTH = 440;
const PADDING = 28;
const COLORS = ["#E8B04B", "#9DA9E8", "#C9CEE4", "#6FD3B5", "#F0C987", "#7D87A8"];
const STROKES = [2, 2, 1.2, 1.5, 1.5, 1.2];

/** Jednoduchá rovnobežková projekcia so zúžením dĺžky podľa zemepisnej šírky – na pár stoviek km stačí. */
function projection(places: Place[]) {
  const lats = places.map((place) => place.lat);
  const lons = places.map((place) => place.lon);
  const latMin = Math.min(...lats, 47.9);
  const latMax = Math.max(...lats, 49.9);
  const lonMin = Math.min(...lons, 16.9);
  const lonMax = Math.max(...lons, 22.4);
  const squeeze = Math.cos((((latMin + latMax) / 2) * Math.PI) / 180);
  const scale = (WIDTH - PADDING * 2) / ((lonMax - lonMin) * squeeze);
  const height = Math.round((latMax - latMin) * scale + PADDING * 2);
  return {
    height,
    point: (place: { lat: number; lon: number }) => ({
      x: PADDING + (place.lon - lonMin) * squeeze * scale,
      y: PADDING + (latMax - place.lat) * scale,
    }),
  };
}

/** Oblúk medzi dvoma miestami (kontrolný bod bokom od úsečky). */
function arc(from: { x: number; y: number }, to: { x: number; y: number }) {
  const mx = (from.x + to.x) / 2;
  const my = (from.y + to.y) / 2;
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  return `M${from.x.toFixed(1)} ${from.y.toFixed(1)}Q${(mx - dy * 0.2).toFixed(1)} ${(my + dx * 0.2).toFixed(1)} ${to.x.toFixed(1)} ${to.y.toFixed(1)}`;
}

export function MigrationMap({ routes, year }: { routes: Route[]; year: number }) {
  const places = useMemo(() => {
    const unique = new Map<string, Place>();
    for (const route of routes) for (const stop of route.stops) unique.set(stop.place.name, stop.place);
    return [...unique.values()];
  }, [routes]);
  const map = useMemo(() => projection(places), [places]);

  // Miesta, kde sa rod už v danom roku objavil, a zoznam zastávok v čase.
  const reached = new Set(routes.flatMap((route) => route.stops.filter((stop) => stop.year <= year).map((stop) => stop.place.name)));
  const stops = routes
    .flatMap((route, order) => route.stops.map((stop) => ({ ...stop, color: COLORS[order % COLORS.length], line: route.label })))
    .sort((left, right) => left.year - right.year);
  const latest = [...stops].reverse().find((stop) => stop.year <= year);

  const title =
    routes.length >= 2
      ? `Cesty ${familyNameGenitive(routes[0].label)} a ${familyNameGenitive(routes[1].label)}`
      : routes[0]
        ? `Cesty ${familyNameGenitive(routes[0].label)}`
        : "Cesty rodu";

  return (
    <aside aria-label="Mapa sťahovania rodu" className="flex min-w-0 flex-[1_1_420px] flex-col gap-4 border-edge px-4 pt-5 md:px-6 lg:border-l lg:py-6">
      <div>
        <p className="text-xs tracking-[0.08em] text-ink-3 uppercase">Cesty rodu</p>
        <h2 className="mt-1 font-serif text-[28px] leading-tight">{title}</h2>
      </div>

      <div className="overflow-hidden rounded-2xl border border-edge bg-panel-deep">
        <svg
          viewBox={`0 0 ${WIDTH} ${map.height}`}
          width="100%"
          role="img"
          aria-label={`Mapa sťahovania: ${routes.map((route) => `${route.label} – ${route.stops.map((stop) => stop.place.name).join(", ")}`).join("; ")}`}
        >
          <g fill="#F2EAD8" opacity="0.35" aria-hidden="true">
            <circle cx="20" cy="20" r="0.8" />
            <circle cx="420" cy="40" r="1" />
            <circle cx="230" cy={map.height - 20} r="0.8" />
            <circle cx="120" cy="60" r="1" />
            <circle cx="380" cy={map.height - 30} r="1" />
          </g>
          <g fontFamily="var(--font-instrument-serif), serif" fontSize="22" fill="#26304D" aria-hidden="true">
            {REGIONS.map((region) => {
              const point = map.point(region);
              return (
                <text key={region.name} x={point.x} y={point.y} textAnchor="middle">
                  {region.name}
                </text>
              );
            })}
          </g>

          {routes.map((route, order) => {
            const color = COLORS[order % COLORS.length];
            return route.stops.slice(1).map((stop, step) => {
              const previous = route.stops[step];
              const span = Math.max(1, stop.year - previous.year);
              const progress = Math.min(1, Math.max(0, (year - previous.year) / span));
              if (progress === 0) return null;
              return (
                <path
                  key={`${route.line}-${step}`}
                  d={arc(map.point(previous.place), map.point(stop.place))}
                  fill="none"
                  stroke={color}
                  strokeWidth={STROKES[order % STROKES.length]}
                  strokeLinecap="round"
                  pathLength={1}
                  strokeDasharray="1 1"
                  strokeDashoffset={1 - progress}
                  opacity={order === 0 ? 1 : 0.75}
                />
              );
            });
          })}

          <g fontFamily="var(--font-inter), sans-serif" fontSize="11">
            {places.map((place) => {
              const point = map.point(place);
              const on = reached.has(place.name);
              const isLatest = latest?.place.name === place.name;
              return (
                <g key={place.name} opacity={on ? 1 : 0.35} style={{ transition: "opacity 300ms ease-out" }}>
                  {isLatest && <circle cx={point.x} cy={point.y} r="14" fill="#F2EAD8" opacity="0.14" />}
                  <circle
                    cx={point.x}
                    cy={point.y}
                    r={isLatest ? 5 : 4}
                    fill={place.fuzzy ? "none" : on ? "#F2EAD8" : "#7D87A8"}
                    stroke={place.fuzzy ? "#E8B04B" : isLatest ? "#F2EAD8" : "none"}
                    strokeWidth="1.5"
                    strokeDasharray={place.fuzzy ? "2 2" : undefined}
                  />
                  <text
                    x={point.x > WIDTH - 90 ? point.x - 8 : point.x + 8}
                    y={point.y - 6}
                    textAnchor={point.x > WIDTH - 90 ? "end" : "start"}
                    fill={isLatest ? "#F2EAD8" : "#C9CEE4"}
                    fontWeight={isLatest ? 500 : 400}
                  >
                    {place.name}
                    {isLatest ? ` ${latest?.year}` : ""}
                  </text>
                </g>
              );
            })}
          </g>
        </svg>
      </div>

      <div className="flex flex-wrap gap-4 text-xs text-ink-2">
        {routes.map((route, order) => (
          <span key={route.line} className="flex items-center gap-1.5">
            <svg width="22" height="8" aria-hidden="true">
              <path d="M1 4h20" stroke={COLORS[order % COLORS.length]} strokeWidth={STROKES[order % STROKES.length]} />
            </svg>
            {route.label}
          </span>
        ))}
      </div>

      <ol className="flex flex-col text-[13px]">
        {stops.map((stop, order) => (
          <li
            key={`${stop.line}-${stop.year}-${order}`}
            className={`grid grid-cols-[52px_14px_minmax(0,1fr)] items-baseline gap-2.5 border-b border-edge py-2 transition-opacity duration-300 ${
              stop.year <= year ? "" : "opacity-35"
            }`}
          >
            <span className="text-ink-3 tabular-nums">{stop.year}</span>
            <span className="size-2 self-center rounded-full" style={{ background: stop.color }} />
            <span>
              <span className="text-ink">{stop.place.name}</span> <span className="text-ink-3">· {stop.text.charAt(0).toLowerCase() + stop.text.slice(1)}</span>
            </span>
          </li>
        ))}
      </ol>
    </aside>
  );
}

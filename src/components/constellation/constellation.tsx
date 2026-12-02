"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { motion, useReducedMotion, type Transition } from "motion/react";
import { select } from "d3-selection";
import "d3-transition";
import { zoom, zoomIdentity, type ZoomBehavior, type ZoomTransform } from "d3-zoom";
import { ArrowUp, Crosshair, Minus, Plus } from "lucide-react";
import { layoutConstellation, pathFromCenter, ringRadius } from "@/lib/constellation-layout";
import { indexFamily, type FamilyGraph } from "@/lib/family";
import { familySummary, generationsHint } from "@/lib/family-summary";
import { INTRO_COOKIE } from "@/lib/cookies";
import { kinshipPath, relationship } from "@/lib/kinship";
import { displayName, firstName, initials, lifeStatuses, lifespan, needsName } from "@/lib/people";
import { Legend } from "./legend";
import { PersonPanel } from "./person-panel";
import { Edge, Star, type NodeView } from "./scene";
import { C, EASE_OUT, easeOutCubic } from "./theme";

type Level = "rod" | "rodina" | "detail";

const LEVELS: { id: Level; label: string }[] = [
  { id: "rod", label: "Rod" },
  { id: "rodina", label: "Rodina" },
  { id: "detail", label: "Detail" },
];

// Konštanty, nie nové objekty pri každom renderi – inak memo v Star/Edge nič nezachráni.
const FLIGHT: Transition = { duration: 1.1, ease: EASE_OUT };
const INSTANT: Transition = { duration: 0 };

const levelFor = (k: number, fit: number): Level => (k < fit * 0.62 ? "rod" : k < fit * 1.55 ? "rodina" : "detail");

/** Odtieň hviezd na pozadí – deterministicky, aby sa pri prekreslení nehýbali. */
function makeSky(count: number) {
  let seed = 7;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  return Array.from({ length: count }, () => ({
    x: random() * 3000 - 750,
    y: random() * 2000 - 500,
    r: [0.6, 0.8, 1, 1.2, 1.5][Math.floor(random() * 5)],
    o: [0.3, 0.5, 0.7, 0.9][Math.floor(random() * 4)],
  }));
}

type Props = { graph: FamilyGraph; viewerId: number; intro: boolean };

const INTRO_MS = 3200;

export function Constellation({ graph, viewerId, intro }: Props) {
  const index = useMemo(() => indexFamily(graph), [graph]);
  const statuses = useMemo(() => lifeStatuses(index), [index]);
  const summary = useMemo(() => familySummary(index), [index]);
  const sky = useMemo(() => makeSky(220), []);
  const reduceMotion = useReducedMotion();

  const searchParams = useSearchParams();
  const requested = Number(searchParams.get("stred"));
  // Stred je len v URL – bez ?stred je v strede ten, kto sa pozerá (aj po „Späť na mňa“).
  const centerId = index.byId.has(requested) ? requested : viewerId;

  // ?vyber=<id> otvorí panel osoby (návrat z profilu), ?vztah=1 rovno ukáže „Ako sme príbuzní“.
  const preselected = Number(searchParams.get("vyber"));
  const [selectedId, setSelectedId] = useState<number | null>(index.byId.has(preselected) ? preselected : centerId);
  // Výber po načítaní (nie ťuknutím) – panel na mobile začne zbalený, aby nezakrýval súhvezdie.
  const [picked, setPicked] = useState(index.byId.has(preselected));
  const [hoverId, setHoverId] = useState<number | null>(null);
  const [relationPath, setRelationPath] = useState<number[] | null>(null);
  const [level, setLevel] = useState<Level>("rodina");
  // Intro len pri prvej návšteve (cookie) a bez prefers-reduced-motion.
  const [introPlaying, setIntroPlaying] = useState(intro);
  const finishIntroRef = useRef<() => void>(() => {});

  const layout = useMemo(() => layoutConstellation(index, centerId), [index, centerId]);

  const views = useMemo(() => {
    const result = new Map<number, NodeView>();
    for (const node of layout.nodes) {
      const person = index.byId.get(node.id)!;
      const status = statuses.get(node.id) ?? "alive";
      const role = relationship(viewerId, node.id, index);
      result.set(node.id, {
        node,
        name: displayName(person),
        shortName: firstName(person),
        initials: initials(person),
        role: role === "ja" ? "vy" : role === "bez väzby" ? "" : role,
        lifespan: lifespan(person, status),
        place: person.birthPlace ?? "",
        status,
        needsName: needsName(person),
        sideInLaw: node.kind === "partner" && node.from !== null && layout.byId.get(node.from)?.ring === node.ring,
      });
    }
    return result;
  }, [layout, index, statuses, viewerId]);

  // Zvýraznená cesta stred → vybraná osoba po čiarach súhvezdia.
  const goldPath = useMemo(() => {
    // Pri „Ako sme príbuzní“ ostane len cesta príbuzenstva.
    if (relationPath || selectedId === null || selectedId === centerId || !layout.byId.has(selectedId)) return new Set<number>();
    return new Set(pathFromCenter(layout, selectedId));
  }, [layout, selectedId, centerId, relationPath]);

  const svgRef = useRef<SVGSVGElement>(null);
  const sceneRef = useRef<SVGGElement>(null);
  const skyRef = useRef<SVGGElement>(null);
  const zoomRef = useRef<ZoomBehavior<SVGSVGElement, unknown> | null>(null);
  const sizeRef = useRef({ width: 0, height: 0, fit: 1 });
  const levelRef = useRef<Level>("rodina");
  const scaleRef = useRef(1);

  const homeTransform = useCallback((k?: number) => {
    const { width, height, fit } = sizeRef.current;
    const mobile = width < 768;
    return zoomIdentity.translate(width / 2, height * (mobile ? 0.46 : 0.56)).scale(k ?? fit);
  }, []);

  const animateTo = useCallback(
    (transform: ZoomTransform, duration = 1000) => {
      const svg = svgRef.current;
      const behavior = zoomRef.current;
      if (!svg || !behavior) return;
      const selection = select(svg);
      if (reduceMotion) selection.call(behavior.transform, transform);
      else selection.transition().duration(duration).ease(easeOutCubic).call(behavior.transform, transform);
    },
    [reduceMotion],
  );

  // d3-zoom: pan, koliesko, pinch. Transformácia ide priamo do DOM, React sa prekreslí len pri zmene úrovne.
  useEffect(() => {
    const svg = svgRef.current!;
    const measure = () => {
      const { width, height } = svg.getBoundingClientRect();
      const mobile = width < 768;
      const fit = mobile ? Math.min(width / 560, height / 760) : Math.min(width / 620, height / 900, 1.05);
      sizeRef.current = { width, height, fit };
    };
    measure();

    const behavior = zoom<SVGSVGElement, unknown>()
      // Silné priblíženie, aby sa dali rozlíšiť aj husté vetvy na okraji.
      .scaleExtent([0.2, 8])
      .filter((event: Event) => !(event.type === "dblclick") && !(event as MouseEvent).button)
      .on("zoom", (event: { transform: ZoomTransform; sourceEvent: Event | null }) => {
        // Používateľ počas intra sám posunul alebo priblížil – intro končí, kamera ostáva, kde ju dal.
        if (introActive && event.sourceEvent) finishIntro(false);
        const t = event.transform;
        scaleRef.current = t.k;
        sceneRef.current?.setAttribute("transform", t.toString());
        skyRef.current?.setAttribute("transform", `translate(${(t.x - sizeRef.current.width / 2) * 0.15} ${(t.y - sizeRef.current.height / 2) * 0.15})`);
        // Hviezdy a mená rastú s priblížením len do ~1,4× (k ≈ 2), potom ostanú rovnako veľké a pribúda len medzi nimi miesta.
        svg.style.setProperty("--node-scale", String(Math.min(1.8, 1 / Math.sqrt(t.k), 1.4 / t.k)));
        const next = levelFor(t.k, sizeRef.current.fit);
        if (next !== levelRef.current) {
          levelRef.current = next;
          svg.dataset.level = next;
          setLevel(next);
        }
      });
    zoomRef.current = behavior;
    let introActive = false;
    let introTimer: ReturnType<typeof setTimeout> | undefined;
    // `resetCamera`: tlačidlo Preskočiť dosadne na stred, gesto používateľa nechá pohľad tak.
    function finishIntro(resetCamera = true) {
      if (!introActive) return;
      introActive = false;
      clearTimeout(introTimer);
      if (resetCamera) select(svg).interrupt().call(behavior.transform, homeTransform());
      else select(svg).interrupt();
      document.cookie = `${INTRO_COOKIE}=1; max-age=31536000; path=/; samesite=lax`;
      setIntroPlaying(false);
    }
    finishIntroRef.current = () => finishIntro(true);
    select(svg).call(behavior);
    if (intro) {
      introActive = true;
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        // Bez animácií: rovno na stred, stav sa zmení až mimo tela efektu.
        select(svg).call(behavior.transform, homeTransform());
        introTimer = setTimeout(() => finishIntro(false), 0);
      } else {
        // Prelet hviezdnou oblohou: kamera z diaľky a zboku dosadne na osobu v strede.
        const { width, height, fit } = sizeRef.current;
        select(svg).call(behavior.transform, zoomIdentity.translate(width * 0.62, height * 0.9).scale(fit * 0.28));
        select(svg).transition().delay(150).duration(INTRO_MS - 500).ease(easeOutCubic).call(behavior.transform, homeTransform());
        introTimer = setTimeout(() => finishIntro(true), INTRO_MS);
      }
    } else {
      select(svg).call(behavior.transform, homeTransform());
    }

    const observer = new ResizeObserver(() => {
      const previous = sizeRef.current;
      measure();
      if (Math.abs(previous.width - sizeRef.current.width) > 40) select(svg).call(behavior.transform, homeTransform());
    });
    observer.observe(svg);
    return () => {
      clearTimeout(introTimer);
      observer.disconnect();
      select(svg).on(".zoom", null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intro sa rozhoduje len pri prvom vykreslení
  }, [homeTransform]);

  // Nový stred: dráhy sa prestavajú (uzly letia na nové miesta) a kamera dosadne na stred.
  // Porovnanie s posledným stredom (nie príznak „prvý beh“), aby dvojitý beh efektu v StrictMode nič nespustil.
  const shownCenter = useRef(centerId);
  useEffect(() => {
    if (shownCenter.current === centerId) return;
    shownCenter.current = centerId;
    const { fit } = sizeRef.current;
    animateTo(homeTransform(Math.max(fit * 0.8, Math.min(scaleRef.current, fit * 1.4))), 1100);
  }, [centerId, animateTo, homeTransform]);

  const setCenter = useCallback(
    (id: number) => {
      setSelectedId(id);
      setPicked(true);
      setRelationPath(null);
      const params = new URLSearchParams(window.location.search);
      if (id === viewerId) params.delete("stred");
      else params.set("stred", String(id));
      const query = params.toString();
      window.history.pushState(null, "", query ? `?${query}` : window.location.pathname);
    },
    [viewerId],
  );

  const select_ = useCallback((id: number) => {
    setSelectedId(id);
    setPicked(true);
    setRelationPath(null);
  }, []);

  const showRelation = useCallback(
    (id: number) => {
      const path = kinshipPath(viewerId, id, index);
      setRelationPath(path);
      if (!path) return;
      // Kamera ukáže celú cestu.
      const points = path.map((step) => layout.byId.get(step)).filter((node) => node !== undefined);
      if (points.length < 2) return;
      const xs = points.map((node) => node.x);
      const ys = points.map((node) => node.y);
      const { width, height } = sizeRef.current;
      const boxWidth = Math.max(...xs) - Math.min(...xs) + 220;
      const boxHeight = Math.max(...ys) - Math.min(...ys) + 220;
      const k = Math.min(width / boxWidth, height / boxHeight, sizeRef.current.fit * 1.3);
      const cx = (Math.max(...xs) + Math.min(...xs)) / 2;
      const cy = (Math.max(...ys) + Math.min(...ys)) / 2;
      const panelShift = width >= 768 ? -180 : 0;
      animateTo(zoomIdentity.translate(width / 2 + panelShift - cx * k, height / 2 - cy * k).scale(k), 900);
    },
    [viewerId, index, layout, animateTo],
  );

  const relationOnLoad = useRef(searchParams.get("vztah") === "1" && index.byId.has(preselected) ? preselected : null);
  useEffect(() => {
    if (relationOnLoad.current === null) return;
    const id = relationOnLoad.current;
    relationOnLoad.current = null;
    showRelation(id);
  }, [showRelation]);

  const zoomBy = (factor: number) => {
    const svg = svgRef.current;
    if (!svg || !zoomRef.current) return;
    const selection = select(svg);
    if (reduceMotion) zoomRef.current.scaleBy(selection, factor);
    else zoomRef.current.scaleBy(selection.transition().duration(300), factor);
  };

  const zoomToLevel = (target: Level) => {
    const fit = sizeRef.current.fit;
    animateTo(homeTransform(target === "rod" ? fit * 0.45 : target === "rodina" ? fit : fit * 2), 700);
  };

  const transition = reduceMotion ? INSTANT : FLIGHT;

  const relationPoints = relationPath
    ?.map((id) => layout.byId.get(id))
    .filter((node) => node !== undefined)
    .map((node) => `${node.x},${node.y}`)
    .join(" L");

  const selected = selectedId !== null ? index.byId.get(selectedId) : undefined;
  const hiddenAncestors = layout.maxAncestorRing - 3;
  const isHome = centerId === viewerId;

  return (
    <div className="relative min-h-[520px] flex-1 overflow-hidden md:h-[calc(100dvh-65px)] md:flex-none">
      <svg
        ref={svgRef}
        data-level="rodina"
        data-intro={introPlaying ? "1" : undefined}
        className="constellation absolute inset-0 size-full touch-none select-none"
        role="group"
        aria-label={`Súhvezdie rodu okolo osoby ${views.get(centerId)?.name}. Typ čiary označuje vzťah.`}
      >
        <g ref={skyRef} fill={C.ink} className="sky" aria-hidden="true">
          {sky.map((star, position) => (
            <circle
              key={position}
              cx={star.x}
              cy={star.y}
              r={star.r}
              opacity={star.o}
              style={{ "--d": `${(position * 37) % 1400}ms` } as React.CSSProperties}
            />
          ))}
        </g>
        <g ref={sceneRef}>
          <g fill="none" aria-hidden="true">
            {[1, 2, 3, 4].map((ring) => (
              <circle
                key={ring}
                r={ringRadius(ring)}
                stroke={ring === 1 ? C.edge : ring === 4 ? "#151D33" : C.raised}
                strokeDasharray={ring === 3 ? "2 6" : ring === 4 ? "2 8" : undefined}
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </g>

          <g aria-hidden="true">
            {layout.nodes.map((node) => {
              if (node.from === null || !node.kind) return null;
              const from = layout.byId.get(node.from)!;
              const dim = hoverId !== null && hoverId !== node.id && hoverId !== node.from;
              return (
                <Edge
                  key={node.id}
                  from={from}
                  to={node}
                  kind={node.kind}
                  ring={node.ring}
                  dim={dim}
                  transition={transition}
                />
              );
            })}
            {layout.partnerLinks.map(([a, b]) => {
              const from = layout.byId.get(a)!;
              const to = layout.byId.get(b)!;
              return (
                <Edge
                  key={`partner-${a}-${b}`}
                  from={from}
                  to={to}
                  kind="partner"
                  ring={Math.max(from.ring, to.ring)}
                  dim={hoverId !== null && hoverId !== a && hoverId !== b}
                  transition={transition}
                />
              );
            })}
          </g>

          <g aria-hidden="true" fill="none" stroke={C.accent}>
            {layout.nodes.map((node) => {
              if (node.from === null || !goldPath.has(node.id) || !goldPath.has(node.from)) return null;
              const from = layout.byId.get(node.from)!;
              return (
                <motion.line
                  key={`gold-${node.id}`}
                  initial={{ x1: from.x, y1: from.y, x2: from.x, y2: from.y }}
                  animate={{ x1: from.x, y1: from.y, x2: node.x, y2: node.y }}
                  transition={reduceMotion ? { duration: 0 } : { duration: 0.4, ease: EASE_OUT }}
                  strokeWidth={2}
                  vectorEffect="non-scaling-stroke"
                />
              );
            })}
            {relationPoints && relationPath && relationPath.length > 1 && (
              <motion.path
                key={relationPath.join("-")}
                d={`M${relationPoints}`}
                initial={{ pathLength: 0, opacity: 0.4 }}
                animate={{ pathLength: 1, opacity: 1 }}
                transition={reduceMotion ? { duration: 0 } : { duration: 1.1, ease: EASE_OUT }}
                strokeWidth={3}
                strokeLinecap="round"
                strokeLinejoin="round"
                className="relation-path"
              />
            )}
          </g>

          <g>
            {layout.nodes.map((node) => {
              const view = views.get(node.id)!;
              const dim =
                hoverId !== null &&
                hoverId !== node.id &&
                layout.byId.get(hoverId)?.from !== node.id &&
                node.from !== hoverId;
              return (
                <Star
                  key={node.id}
                  view={view}
                  isCenter={node.id === centerId}
                  isSelected={node.id === selectedId}
                  dim={dim}
                  transition={transition}
                  onSelect={select_}
                  onCenter={setCenter}
                  onHover={setHoverId}
                />
              );
            })}
          </g>
        </g>
      </svg>

      <div className="pointer-events-none absolute top-6 left-6 hidden flex-col gap-1.5 md:flex">
        <p className="text-xs tracking-[0.08em] text-ink-3 uppercase">Rod Novákovcov</p>
        <p className="font-serif text-[34px] leading-[1.05]">{summary.title}</p>
        {summary.subtitle && <p className="text-[13px] text-ink-3">{summary.subtitle}</p>}
      </div>

      {hiddenAncestors > 0 && level !== "rod" && (
        <div className="pointer-events-none absolute top-6 left-1/2 hidden -translate-x-1/2 items-center gap-2 rounded-full border border-edge-2 bg-panel px-3 py-1.5 text-xs text-ink-2 lg:flex">
          <ArrowUp size={14} strokeWidth={1.8} aria-hidden="true" />
          {generationsHint(hiddenAncestors)}
        </div>
      )}

      {selected && !introPlaying && (
        <PersonPanel
          key={`${selected.id}-${picked}`}
          minimized={!picked}
          person={selected}
          index={index}
          viewerId={viewerId}
          centerId={centerId}
          status={statuses.get(selected.id) ?? "alive"}
          relationPath={relationPath}
          onCenter={setCenter}
          onHowRelated={showRelation}
          onClose={() => setSelectedId(null)}
        />
      )}

      <div className="pointer-events-none absolute inset-x-6 bottom-6 hidden flex-wrap items-end justify-between gap-4 md:flex">
        <Legend className="pointer-events-auto max-w-[560px]" />
        <div role="group" aria-label="Úroveň priblíženia" className="pointer-events-auto flex items-center gap-1 rounded-control border border-edge-2 bg-panel p-1 text-[13px]">
          {LEVELS.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={level === item.id}
              onClick={() => zoomToLevel(item.id)}
              className={`min-h-9 rounded-lg px-3 ${level === item.id ? "bg-edge-2 font-medium text-ink" : "text-ink-3 hover:text-ink"}`}
            >
              {item.label}
            </button>
          ))}
        </div>
        <div className="pointer-events-auto flex gap-2">
          <button type="button" aria-label="Oddialiť" onClick={() => zoomBy(1 / 1.4)} className="flex size-11 items-center justify-center rounded-control border border-edge-2 bg-panel">
            <Minus size={18} strokeWidth={1.6} aria-hidden="true" />
          </button>
          <button type="button" aria-label="Priblížiť" onClick={() => zoomBy(1.4)} className="flex size-11 items-center justify-center rounded-control border border-edge-2 bg-panel">
            <Plus size={18} strokeWidth={1.6} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => (isHome ? animateTo(homeTransform(), 700) : setCenter(viewerId))}
            className="flex h-11 items-center gap-2 rounded-control border border-edge-2 bg-panel px-3.5 text-[13px]"
          >
            <Crosshair size={16} strokeWidth={1.6} aria-hidden="true" />
            Späť na mňa
          </button>
        </div>
      </div>

      {introPlaying && (
        <button
          type="button"
          onClick={() => finishIntroRef.current()}
          className="absolute bottom-[calc(var(--tab-bar-h)+36px)] left-1/2 z-30 min-h-11 -translate-x-1/2 rounded-full border border-edge-2 bg-panel/90 px-5 text-sm text-ink-2 hover:text-ink md:bottom-24"
        >
          Preskočiť intro
        </button>
      )}

      <div className="absolute inset-x-4 top-3 flex items-start justify-between gap-2 md:hidden">
        <Legend compact />
        {!isHome && (
          <button
            type="button"
            onClick={() => setCenter(viewerId)}
            className="flex h-9 flex-none items-center gap-1.5 rounded-full border border-edge-2 bg-panel px-3 text-xs"
          >
            <Crosshair size={14} strokeWidth={1.6} aria-hidden="true" />
            Späť na mňa
          </button>
        )}
      </div>
    </div>
  );
}

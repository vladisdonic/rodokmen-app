"use client";

import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type Dispatch, type RefObject, type SetStateAction } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowDown, ArrowUp, ChevronDown, Crosshair, Minus, Plus, Printer, UserPlus } from "lucide-react";
import { Avatar } from "@/components/avatar";
import { PersonPicker } from "@/components/person-picker";
import { yearOf } from "@/lib/dates";
import { childrenOf, indexFamily, parentsOf, partnersOf, siblingsOf, type FamilyGraph, type FamilyIndex } from "@/lib/family";
import { displayName, firstName, initials, lifeStatuses } from "@/lib/people";
import type { SearchItem } from "@/lib/search";
import { treeCardText } from "@/lib/tree-card";
import { cardWidthFor, generationLabel, layoutTree, TREE_CARD, type TreeCard, type TreeLayout } from "@/lib/tree-layout";

type Props = { graph: FamilyGraph; viewerId: number; people: SearchItem[] };

/** Popis karty (osoba, stav, štyri riadky textu) pre daný stred stromu. */
function useDescribe(index: FamilyIndex, viewerId: number, centerId: number) {
  const statuses = useMemo(() => lifeStatuses(index), [index]);
  return useCallback(
    (id: number) => {
      const status = statuses.get(id) ?? "alive";
      return { person: index.byId.get(id)!, status, ...treeCardText(index, status, viewerId, centerId, id) };
    },
    [index, statuses, viewerId, centerId],
  );
}

type Describe = ReturnType<typeof useDescribe>;

// Typografia kariet; meranie šírky musí používať tie isté písma a veľkosti.
const NAME_PX = 16;
const ROLE_PX = 12;
const YEARS_PX = 11.5;

/**
 * Šírka najdlhšieho riadku spomedzi zobrazených osôb (canvas measureText). Kým sa nenačítajú
 * písma, vracia null a strom použije predvolenú šírku – rovnakú ako pri vykreslení na serveri.
 */
function useCardWidth(ids: number[], describe: Describe) {
  const [fonts, setFonts] = useState<{ serif: string; sans: string } | null>(null);
  useEffect(() => {
    let alive = true;
    document.fonts.ready.then(() => {
      if (!alive) return;
      const style = getComputedStyle(document.documentElement);
      setFonts({
        serif: style.getPropertyValue("--font-instrument-serif").trim() || "Georgia, serif",
        sans: style.getPropertyValue("--font-inter").trim() || "system-ui, sans-serif",
      });
    });
    return () => {
      alive = false;
    };
  }, []);

  return useMemo(() => {
    if (!fonts) return null;
    const context = document.createElement("canvas").getContext("2d");
    if (!context) return null;
    const width = (text: string, font: string) => {
      if (!text) return 0;
      context.font = font;
      return context.measureText(text).width;
    };
    const widths = [...new Set(ids)].flatMap((id) => {
      const card = describe(id);
      return [
        width(card.given, `${card.unnamed ? "italic " : ""}400 ${NAME_PX}px ${fonts.serif}`),
        width(card.surname, `400 ${NAME_PX}px ${fonts.serif}`),
        width(card.role, `400 ${ROLE_PX}px ${fonts.sans}`),
        width(card.years, `400 ${YEARS_PX}px ${fonts.sans}`),
      ];
    });
    return cardWidthFor(widths);
  }, [fonts, ids, describe]);
}

function setCenterInUrl(id: number, viewerId: number) {
  const params = new URLSearchParams(window.location.search);
  if (id === viewerId) params.delete("stred");
  else params.set("stred", String(id));
  const query = params.toString();
  window.history.pushState(null, "", query ? `?${query}` : window.location.pathname);
}

export function FamilyTree({ graph, viewerId, people }: Props) {
  const index = useMemo(() => indexFamily(graph), [graph]);
  const searchParams = useSearchParams();
  const requested = Number(searchParams.get("stred"));
  const centerId = index.byId.has(requested) ? requested : viewerId;
  const describe = useDescribe(index, viewerId, centerId);
  const setCenter = useCallback((id: number) => setCenterInUrl(id, viewerId), [viewerId]);

  return (
    <>
      <div className="hidden md:contents print:contents">
        <DesktopTree index={index} centerId={centerId} viewerId={viewerId} people={people} describe={describe} setCenter={setCenter} />
      </div>
      <div className="md:hidden print:hidden">
        <MobileTree index={index} centerId={centerId} describe={describe} setCenter={setCenter} />
      </div>
    </>
  );
}

function DesktopTree({
  index,
  centerId,
  viewerId,
  people,
  describe,
  setCenter,
}: {
  index: FamilyIndex;
  centerId: number;
  viewerId: number;
  people: SearchItem[];
  describe: Describe;
  setCenter: (id: number) => void;
}) {
  const [ancestors, setAncestors] = useState(6);
  const [descendants, setDescendants] = useState(4);
  const [siblings, setSiblings] = useState(false);
  const [partners, setPartners] = useState(true);
  const [scale, setScale] = useState(1);
  const [picking, setPicking] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);

  // Najprv rozloženie s predvolenou šírkou (kvôli zoznamu osôb), potom s nameranou, ak sa líši.
  const draft = useMemo(
    () => layoutTree(index, centerId, { ancestors, descendants, siblings, partners }),
    [index, centerId, ancestors, descendants, siblings, partners],
  );
  const ids = useMemo(() => draft.cards.map((card) => card.id), [draft]);
  const cardWidth = useCardWidth(ids, describe);
  const layout = useMemo(
    () =>
      cardWidth === null || cardWidth === TREE_CARD.defaultW
        ? draft
        : layoutTree(index, centerId, { ancestors, descendants, siblings, partners, cardWidth }),
    [draft, cardWidth, index, centerId, ancestors, descendants, siblings, partners],
  );
  const center = index.byId.get(centerId)!;
  const centerCard = layout.cards.find((card) => card.id === centerId)!;

  // Nový stred (aj prvé rozloženie s nameranou šírkou) dáme doprostred obrazovky. Pri inej zmene
  // rozloženia (filtre) ostane karta stredu na rovnakom mieste obrazovky, nech pohľad neskáče.
  const anchor = useRef<{ centerId: number; x: number; y: number; measured: boolean } | null>(null);
  useLayoutEffect(() => {
    const element = scroller.current;
    if (!element || !centerCard) return;
    const x = centerCard.x + centerCard.w / 2;
    const y = centerCard.y + centerCard.h / 2;
    const previous = anchor.current;
    if (!previous || previous.centerId !== centerId || !previous.measured) {
      element.scrollTo({ left: x * scale - element.clientWidth / 2, top: y * scale - element.clientHeight / 2 });
    } else {
      element.scrollBy({ left: (x - previous.x) * scale, top: (y - previous.y) * scale });
    }
    anchor.current = { centerId, x, y, measured: cardWidth !== null };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- len pri novom rozložení, nie pri každom priblížení
  }, [layout]);
  const counter = (label: string, value: number, set: (value: number) => void, max: number) => (
    <span className="flex items-center gap-2">
      {label}
      <button type="button" aria-label={`Menej: ${label.toLowerCase()}`} disabled={value <= 0} onClick={() => set(value - 1)} className="flex size-8 items-center justify-center rounded-lg border border-edge-2 disabled:opacity-40">
        <Minus size={14} aria-hidden="true" />
      </button>
      <span className="min-w-4 text-center font-medium text-ink">{value}</span>
      <button type="button" aria-label={`Viac: ${label.toLowerCase()}`} disabled={value >= max} onClick={() => set(value + 1)} className="flex size-8 items-center justify-center rounded-lg border border-edge-2 disabled:opacity-40">
        <Plus size={14} aria-hidden="true" />
      </button>
    </span>
  );

  return (
    <div className="flex h-[calc(100dvh-65px)] flex-col print:h-auto">
      <div className="flex min-h-14 flex-wrap items-center gap-x-5 gap-y-3 border-b border-edge px-6 py-2 text-[13px] text-ink-2 print:hidden">
        <span>Strom okolo</span>
        <div className="relative">
          <button
            type="button"
            onClick={() => setPicking((value) => !value)}
            aria-expanded={picking}
            className="flex h-9 items-center gap-2 rounded-[10px] border border-edge-2 bg-panel px-3 text-ink"
          >
            <span className="size-2 rounded-full bg-accent" aria-hidden="true" />
            {displayName(center)}
            <ChevronDown size={14} className="text-ink-3" aria-hidden="true" />
          </button>
          {picking && (
            <div className="absolute top-11 left-0 z-30 w-72">
              <PersonPicker
                autoFocus
                items={people}
                onPick={(item) => {
                  setPicking(false);
                  setCenter(item.id);
                }}
              />
            </div>
          )}
        </div>
        {centerId !== viewerId && (
          <button type="button" onClick={() => setCenter(viewerId)} className="flex h-9 items-center gap-1.5 rounded-[10px] px-2 text-ink-2 hover:text-ink">
            <Crosshair size={14} aria-hidden="true" /> Späť na mňa
          </button>
        )}
        <span className="h-6 w-px bg-edge-2" aria-hidden="true" />
        {counter("Predkovia", ancestors, setAncestors, 6)}
        {counter("Potomkovia", descendants, setDescendants, 4)}
        <label className="flex cursor-pointer items-center gap-2">
          <input type="checkbox" checked={siblings} onChange={(event) => setSiblings(event.target.checked)} className="size-4 accent-accent" />
          Súrodenci
        </label>
        <label className="flex cursor-pointer items-center gap-2">
          <input type="checkbox" checked={partners} onChange={(event) => setPartners(event.target.checked)} className="size-4 accent-accent" />
          Partneri
        </label>
        <button type="button" onClick={() => window.print()} className="ml-auto flex h-9 items-center gap-2 rounded-[10px] border border-edge-2 px-3.5 text-ink">
          <Printer size={14} aria-hidden="true" /> Exportovať do PDF
        </button>
      </div>

      <div ref={scroller} className="tree-canvas relative flex-1 overflow-auto print:overflow-visible">
        {/* Kým nie je zmeraná šírka kariet, strom je skrytý – inak by po načítaní písiem poskočil. */}
        <div
          className={`relative ${cardWidth === null ? "invisible" : ""}`}
          style={{ width: layout.width * scale, height: layout.height * scale }}
        >
          <div className="absolute top-0 left-0 origin-top-left" style={{ width: layout.width, height: layout.height, transform: `scale(${scale})` }}>
            <svg width={layout.width} height={layout.height} className="absolute inset-0" aria-hidden="true">
              <g fill="#0E1428" stroke="#26304D">
                {layout.frames.map((frame, position) => (
                  <rect
                    key={position}
                    x={frame.x}
                    y={frame.y}
                    width={frame.w}
                    height={frame.h}
                    rx={20}
                    fill={frame.highlight ? "#121A2E" : "#0E1428"}
                    stroke={frame.highlight ? "#E8B04B" : "#26304D"}
                    strokeOpacity={frame.highlight ? 0.6 : 1}
                  />
                ))}
              </g>
              <g fill="none" strokeWidth="1.5">
                {[...layout.links].sort((left, right) => Number(left.gold) - Number(right.gold)).map((link, position) => (
                  <path
                    key={position}
                    d={link.d}
                    stroke={link.gold ? "#E8B04B" : "#3A4670"}
                    strokeWidth={link.gold ? 2 : 1.5}
                    strokeDasharray={link.kind === "sibling" ? "4 5" : undefined}
                  />
                ))}
              </g>
              {layout.frames
                .filter((frame) => frame.weddingYear !== null)
                .map((frame, position) => (
                  <g key={`w-${position}`}>
                    <rect x={frame.x + frame.w / 2 - 26} y={frame.y - 8} width="52" height="16" rx="8" fill="#0B1020" />
                    <text
                      x={frame.x + frame.w / 2}
                      y={frame.y + 4}
                      textAnchor="middle"
                      fontFamily="var(--font-inter)"
                      fontSize="11"
                      fill={frame.highlight ? "#E8B04B" : "#C9CEE4"}
                    >
                      ∞ {frame.weddingYear}
                    </text>
                  </g>
                ))}
            </svg>

            {layout.rows.map(({ row, y }) => (
              <p
                key={row}
                className={`absolute left-2 text-[11px] leading-snug ${row === 0 ? "text-accent" : "text-ink-3"}`}
                style={{ top: y + 20 }}
              >
                {generationLabel(row, firstName(center))}
              </p>
            ))}

            {layout.cards.map((card) => (
              <Card key={`${card.id}-${card.row}`} card={card} isCenter={card.id === centerId} describe={describe} setCenter={setCenter} />
            ))}

            {layout.chip && (
              <button
                type="button"
                onClick={() => setSiblings(true)}
                className="absolute rounded-full border border-dashed border-edge-3 bg-night text-[13px] text-ink-2 hover:text-ink"
                style={{ left: layout.chip.x, top: layout.chip.y, width: layout.chip.w, height: layout.chip.h }}
              >
                + {layout.chip.count} {layout.chip.count === 1 ? "súrodenec" : layout.chip.count <= 4 ? "súrodenci" : "súrodencov"}
              </button>
            )}
          </div>
        </div>
      </div>

      <MiniMap layout={layout} scale={scale} setScale={setScale} scroller={scroller} />
    </div>
  );
}

/**
 * Mini mapa s výrezom obrazovky. Pozíciu posúvania sleduje sama, aby scroll neprekresľoval celý strom.
 */
function MiniMap({
  layout,
  scale,
  setScale,
  scroller,
}: {
  layout: TreeLayout;
  scale: number;
  setScale: Dispatch<SetStateAction<number>>;
  scroller: RefObject<HTMLDivElement | null>;
}) {
  const [view, setView] = useState({ left: 0, top: 0, width: 1, height: 1 });
  useEffect(() => {
    const element = scroller.current;
    if (!element) return;
    const update = () =>
      setView({ left: element.scrollLeft, top: element.scrollTop, width: element.clientWidth, height: element.clientHeight });
    update();
    element.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      element.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [scroller, layout, scale]);

  const miniScale = 160 / Math.max(layout.width, 1);
  return (
      <div className="pointer-events-auto absolute right-6 bottom-6 flex w-[180px] flex-col gap-2 rounded-card border border-edge-2 bg-panel p-2.5 print:hidden">
        <svg
          width="160"
          height={Math.max(40, layout.height * miniScale)}
          role="img"
          aria-label="Mini mapa celého stromu"
          className="cursor-pointer rounded-md bg-night"
          onClick={(event) => {
            const rect = event.currentTarget.getBoundingClientRect();
            const x = (event.clientX - rect.left) / miniScale;
            const y = (event.clientY - rect.top) / miniScale;
            scroller.current?.scrollTo({ left: x * scale - view.width / 2, top: y * scale - view.height / 2, behavior: "smooth" });
          }}
        >
          {layout.frames.map((frame, position) => (
            <rect
              key={position}
              x={frame.x * miniScale}
              y={frame.y * miniScale}
              width={Math.max(2, frame.w * miniScale)}
              height={Math.max(2, frame.h * miniScale)}
              rx="1.5"
              fill={frame.highlight ? "#E8B04B" : "#3A4670"}
            />
          ))}
          <rect
            x={(view.left / scale) * miniScale}
            y={(view.top / scale) * miniScale}
            width={(view.width / scale) * miniScale}
            height={(view.height / scale) * miniScale}
            rx="3"
            fill="none"
            stroke="#E8B04B"
            strokeWidth="1.5"
          />
        </svg>
        <div className="flex gap-1.5">
          <button type="button" aria-label="Oddialiť" onClick={() => setScale((value) => Math.max(0.4, +(value - 0.15).toFixed(2)))} className="flex h-8 flex-1 items-center justify-center rounded-lg border border-edge-2">
            <Minus size={14} aria-hidden="true" />
          </button>
          <button type="button" aria-label="Priblížiť" onClick={() => setScale((value) => Math.min(1.6, +(value + 0.15).toFixed(2)))} className="flex h-8 flex-1 items-center justify-center rounded-lg border border-edge-2">
            <Plus size={14} aria-hidden="true" />
          </button>
        </div>
      </div>
  );
}

/**
 * Meno na dva riadky, pod ním tlmenejšie vzťah a roky; prázdne riadky držia rovnakú výšku kariet.
 * V strome majú karty pevnú šírku, takže sa extrémy orežú (celý text je v `title`); na mobile sa
 * text zalamuje, lebo `title` sa na dotyk nezobrazí.
 */
function PersonLines({ card, isCenter = false, wrap = false }: { card: ReturnType<Describe>; isCenter?: boolean; wrap?: boolean }) {
  const fit = wrap ? "break-words" : "truncate";
  return (
    <span className="flex min-w-0 flex-1 flex-col">
      <span
        className={`${fit} font-serif leading-[1.1] ${card.unnamed ? "text-ink-3 italic" : "text-ink"}`}
        style={{ fontSize: NAME_PX }}
      >
        {card.given || "\u00a0"}
      </span>
      <span className={`${fit} font-serif leading-[1.1] text-ink`} style={{ fontSize: NAME_PX }}>
        {card.surname || "\u00a0"}
      </span>
      <span className={`mt-[6px] ${fit} leading-[16px] ${isCenter ? "text-accent" : "text-ink-2"}`} style={{ fontSize: ROLE_PX }}>
        {card.role || "\u00a0"}
      </span>
      <span className={`${fit} leading-[16px] text-ink-3 tabular-nums`} style={{ fontSize: YEARS_PX }}>
        {card.years || "\u00a0"}
      </span>
    </span>
  );
}

/** Memo: karta sa prekreslí len pri zmene rozloženia alebo stredu, nie pri priblížení. */
const Card = memo(function Card({
  card,
  isCenter,
  describe,
  setCenter,
}: {
  card: TreeCard;
  isCenter: boolean;
  describe: Describe;
  setCenter: (id: number) => void;
}) {
  const described = describe(card.id);
  const { person, status, label } = described;
  const name = displayName(person);
  return (
    <div className="group absolute" style={{ left: card.x, top: card.y, width: card.w, height: card.h }}>
      <Link
        href={`/osoba/${card.id}`}
        aria-label={label}
        title={label}
        className={`flex size-full items-center rounded-card transition-colors duration-150 ${isCenter ? "bg-raised" : "hover:bg-raised"}`}
        style={{ paddingInline: TREE_CARD.padX, gap: TREE_CARD.textGap }}
      >
        <Avatar initials={initials(person)} portraitId={person.portraitId} status={status} size={TREE_CARD.avatar} highlight={isCenter} />
        <PersonLines card={described} isCenter={isCenter} />
      </Link>
      <span className="absolute -top-3.5 right-2 flex gap-1 opacity-0 transition-opacity duration-150 group-focus-within:opacity-100 group-hover:opacity-100 print:hidden">
        <Link
          href={`/pridat?k=${card.id}`}
          aria-label={`Pridať príbuzného k osobe ${name}`}
          className="flex size-7 items-center justify-center rounded-full border border-edge-2 bg-panel text-ink-3 hover:text-ink"
        >
          <UserPlus size={14} aria-hidden="true" />
        </Link>
        {!isCenter && (
          <button
            type="button"
            aria-label={`Dať ${name} do stredu stromu`}
            onClick={() => setCenter(card.id)}
            className="flex size-7 items-center justify-center rounded-full border border-edge-2 bg-panel text-ink-3 hover:text-ink"
          >
            <Crosshair size={14} aria-hidden="true" />
          </button>
        )}
      </span>
    </div>
  );
});

/** Mobil: tri generácie (rodičia – osoba s partnerom a súrodencami – deti), šípky posúvajú o generáciu. */
function MobileTree({
  index,
  centerId,
  describe,
  setCenter,
}: {
  index: FamilyIndex;
  centerId: number;
  describe: Describe;
  setCenter: (id: number) => void;
}) {
  const center = describe(centerId);
  const parents = parentsOf(index, centerId);
  const kids = childrenOf(index, centerId);
  const siblings = siblingsOf(index, centerId);
  const partner = partnersOf(index, centerId)[0];

  const small = (id: number) => {
    const card = describe(id);
    return (
      <Link
        key={id}
        href={`/osoba/${id}`}
        title={card.label}
        className="flex min-h-[88px] min-w-0 items-center gap-2.5 rounded-2xl border border-edge-2 bg-panel px-3 py-2.5"
      >
        <Avatar initials={initials(card.person)} portraitId={card.person.portraitId} status={card.status} size={36} />
        <PersonLines card={card} wrap />
      </Link>
    );
  };

  /**
   * Posun o generáciu po jednej vetve: nad každým rodičom jeho rodičia, pod každým dieťaťom jeho deti.
   * Ťuknutie dá do stredu toho rodiča či dieťa, takže si človek vyberie, ktorou vetvou pokračuje.
   */
  const branch = (via: number, up: boolean) => {
    const next = up ? parentsOf(index, via) : childrenOf(index, via);
    if (next.length === 0) return <span key={`branch-${via}`} aria-hidden="true" />;
    const names = next.map((id) => firstName(index.byId.get(id)!));
    const viaName = firstName(index.byId.get(via)!);
    return (
      <button
        key={`branch-${via}`}
        type="button"
        onClick={() => setCenter(via)}
        aria-label={`${up ? "Rodičia" : "Deti"} – ${viaName}: ${names.join(", ")}`}
        className="flex min-h-11 min-w-0 items-center justify-center gap-1.5 rounded-card border border-dashed border-edge-3 px-2.5 text-[13px] text-ink-2"
      >
        {up ? <ArrowUp size={15} className="flex-none" aria-hidden="true" /> : <ArrowDown size={15} className="flex-none" aria-hidden="true" />}
        <span className="truncate">
          {names.slice(0, 3).join(", ")}
          {names.length > 3 ? ` +${names.length - 3}` : ""}
        </span>
      </button>
    );
  };
  const upBranches = parents.filter((id) => parentsOf(index, id).length > 0);
  // Prerušované čiary len pod tými stĺpcami, nad ktorými je tlačidlo vetvy (89 = ľavý, 269 = pravý stĺpec).
  const upLines = parents
    .map((id, column) => (parentsOf(index, id).length > 0 ? `M${column === 0 ? 89 : 269} 0V28` : ""))
    .join("");

  const connector = (path: string, gold = false, dashed = false) => (
    <svg width="100%" height="28" viewBox="0 0 358 28" preserveAspectRatio="none" aria-hidden="true">
      <path d={path} fill="none" stroke={gold ? "#E8B04B" : "#3A4670"} strokeWidth="1.5" strokeDasharray={dashed ? "3 4" : undefined} vectorEffect="non-scaling-stroke" />
    </svg>
  );

  const partnerPerson = partner ? describe(partner.id) : null;
  const weddingYear = partner?.partnership.kind === "marriage" ? yearOf(partner.partnership.weddingText) : null;

  return (
    <div className="flex flex-col px-4 pt-4 pb-8">
      {upBranches.length > 0 && (
        <>
          <p className="mb-2 text-center text-xs text-ink-3">{upBranches.length > 1 ? "Starí rodičia – vyberte stranu" : "Starí rodičia"}</p>
          <div className="grid grid-cols-2 gap-4">{parents.map((id) => branch(id, true))}</div>
          {connector(upLines, false, true)}
        </>
      )}
      {parents.length > 0 && <div className="grid grid-cols-2 gap-4">{parents.map((id) => small(id))}</div>}
      {parents.length > 0 && connector("M89 0V14H269V0M179 14V28", true)}

      <div className="flex flex-col gap-3.5 rounded-[22px] border-[1.5px] border-accent bg-raised p-4">
        <div className="flex items-center gap-3.5">
          <Avatar initials={initials(center.person)} portraitId={center.person.portraitId} status={center.status} size={64} highlight />
          <span className="flex min-w-0 flex-col">
            <span className="font-serif text-[30px] leading-none">{displayName(center.person)}</span>
            {center.role && <span className="mt-1.5 text-xs text-accent">{center.role}</span>}
            {center.years && <span className="mt-0.5 text-xs text-ink-3 tabular-nums">{center.years}</span>}
          </span>
        </div>
        {partnerPerson && partner && (
          <Link href={`/osoba/${partner.id}`} className="flex items-center gap-2.5 rounded-card bg-panel px-3 py-2.5">
            <Avatar initials={initials(partnerPerson.person)} portraitId={partnerPerson.person.portraitId} status={partnerPerson.status} size={32} />
            <span className="flex-1 text-[13px]">
              <span className="font-serif text-[17px]">{displayName(partnerPerson.person)}</span>
              <br />
              <span className="text-[11px] text-ink-3">
                {[partnerPerson.role, partnerPerson.years, weddingYear ? `sobáš ${weddingYear}${partner.partnership.weddingPlace ? `, ${partner.partnership.weddingPlace}` : ""}` : ""]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </span>
          </Link>
        )}
        {siblings.length > 0 && (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-3">
            Súrodenci:
            {siblings.map((id) => (
              <button key={id} type="button" onClick={() => setCenter(id)} className="min-h-8 text-ink-2 underline underline-offset-2">
                {firstName(index.byId.get(id)!)}
              </button>
            ))}
          </div>
        )}
      </div>

      {kids.length > 0 && connector(kids.length > 1 ? "M179 0V14H89V28M179 14H269V28" : "M179 0V28")}
      {kids.length > 0 && (
        <div className="grid grid-cols-2 gap-x-4 gap-y-5">
          {kids.map((id) => (
            <div key={id} className="flex min-w-0 flex-col gap-2">
              {small(id)}
              {childrenOf(index, id).length > 0 && branch(id, false)}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

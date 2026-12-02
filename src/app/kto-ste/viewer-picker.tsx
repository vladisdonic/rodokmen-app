"use client";

import { useMemo, useState } from "react";
import { Search as SearchIcon } from "lucide-react";
import { chooseViewer } from "@/app/actions/viewer";
import { yearOf } from "@/lib/dates";
import { indexFamily, type FamilyGraph, type Person } from "@/lib/family";
import { relationshipToViewer, NO_RELATION } from "@/lib/kinship";
import { displayName, firstName, initials, lifeStatuses, lifespan, needsName } from "@/lib/people";
import { normalize } from "@/lib/text";

const INITIAL_COUNT = 12;

type Props = {
  graph: FamilyGraph;
  candidateIds: number[];
  initialId: number;
  fallbackId: number;
  next?: string;
};

export function ViewerPicker({ graph, candidateIds, initialId, fallbackId, next }: Props) {
  const index = useMemo(() => indexFamily(graph), [graph]);
  const fallback = index.byId.get(fallbackId);
  const fallbackName = fallback ? displayName(fallback) : null;
  const statuses = useMemo(() => lifeStatuses(index), [index]);
  const [query, setQuery] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [picked, setPicked] = useState(candidateIds.includes(initialId) ? initialId : candidateIds[0]);

  const candidates = useMemo(() => candidateIds.map((id) => index.byId.get(id)!), [candidateIds, index]);
  const filtered = useMemo(() => {
    const tokens = normalize(query).split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return showAll ? candidates : candidates.slice(0, INITIAL_COUNT);
    return candidates.filter((person) => {
      const haystack = normalize([displayName(person), person.birthSurname, person.title].filter(Boolean).join(" "));
      return tokens.every((token) => haystack.includes(token));
    });
  }, [candidates, query, showAll]);

  // Dve známe osoby na ukážku vzťahu: otec predvolenej osoby a najmladší člen rodu.
  const anchors = useMemo(() => {
    const father = fallback?.fatherId ? index.byId.get(fallback.fatherId) : undefined;
    const youngest = graph.people
      .filter((person) => !needsName(person) && yearOf(person.birthText) !== null)
      .sort((left, right) => (yearOf(right.birthText) ?? 0) - (yearOf(left.birthText) ?? 0))[0];
    return [father, youngest].filter((person): person is Person => Boolean(person));
  }, [fallback, graph.people, index]);

  const selected = index.byId.get(picked);
  const preview = selected
    ? anchors
        .filter((anchor) => anchor.id !== selected.id)
        .map((anchor, position) => ({
          name: position === 0 ? displayName(anchor) : firstName(anchor),
          relation: relationshipToViewer(selected.id, anchor.id, index),
          verb: position === 0 ? " bude " : " ",
        }))
        .filter((item) => item.relation !== NO_RELATION)
    : [];

  const meta = (person: Person) => lifespan(person, statuses.get(person.id) ?? "alive") || person.birthPlace || "";

  return (
    <form action={chooseViewer} className="relative flex min-h-dvh flex-col bg-night md:items-center md:justify-center md:bg-abyss md:px-6 md:py-12">
      {next && <input type="hidden" name="next" value={next} />}

      <svg
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        className="pointer-events-none absolute inset-0 hidden size-full opacity-35 md:block"
        aria-hidden="true"
      >
        <g fill="none" stroke="#26304D">
          <circle cx="720" cy="450" r="180" />
          <circle cx="720" cy="450" r="320" />
          <circle cx="720" cy="450" r="460" strokeDasharray="2 6" />
        </g>
        <g fill="#9DA9E8">
          {[
            [630, 294, 4], [810, 294, 4], [900, 450, 4], [540, 450, 4], [630, 606, 4],
            [810, 606, 4], [475, 245, 3], [965, 245, 3], [600, 150, 3], [840, 150, 3],
          ].map(([cx, cy, r]) => (
            <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={r} />
          ))}
        </g>
      </svg>

      <section
        aria-labelledby="kto"
        className="relative flex w-full flex-1 flex-col gap-6 pb-48 md:max-w-[780px] md:flex-none md:rounded-[28px] md:border md:border-edge-2 md:bg-panel-deep md:p-10"
      >
        <div className="flex flex-col gap-2.5 px-5 pt-7 md:p-0">
          <p className="text-xs tracking-[0.08em] text-ink-3 uppercase">Vitajte v rodokmeni Novákovcov</p>
          <h1 id="kto" className="font-serif text-[52px] leading-none md:text-[64px]">
            Kto ste?
          </h1>
          <p className="max-w-[600px] text-sm leading-relaxed text-ink-2 md:text-base">
            Súhvezdie postavíme okolo vás a pri každom človeku uvidíte, ako ste príbuzní. Nie je to prihlásenie,
            len nastavenie v tomto prehliadači.
          </p>
          <label className="mt-1.5 flex h-12 items-center gap-2.5 rounded-card border border-edge-3 bg-panel px-4 md:h-[52px]">
            <SearchIcon size={18} strokeWidth={1.6} className="text-ink-3" aria-hidden="true" />
            <span className="sr-only">Vaše meno</span>
            <input
              type="search"
              placeholder="Napíšte svoje meno"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                // Enter vo vyhľadávaní nemá odoslať formulár ako „Len sa pozerám“.
                if (event.key === "Enter") event.preventDefault();
              }}
              className="min-w-0 flex-1 border-0 bg-transparent text-base text-ink outline-none"
            />
          </label>
        </div>

        <div
          role="radiogroup"
          aria-label="Vyberte seba"
          className="flex flex-col px-5 md:grid md:grid-cols-[repeat(auto-fill,minmax(160px,1fr))] md:gap-2.5 md:p-0"
        >
          {filtered.map((person) => {
            const on = person.id === picked;
            return (
              <button
                key={person.id}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setPicked(person.id)}
                className={[
                  "flex min-h-[58px] items-center gap-3 border-b border-raised text-left md:min-h-[60px] md:gap-2.5 md:rounded-card md:px-3 md:py-2",
                  on ? "md:border-2 md:border-accent md:bg-raised" : "md:border md:border-edge-2",
                ].join(" ")}
              >
                <span
                  className={`flex size-10 flex-none items-center justify-center rounded-full font-serif text-base text-night md:size-9 md:text-[15px] ${
                    on ? "bg-accent" : "bg-ink"
                  }`}
                >
                  {initials(person)}
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="font-serif text-[19px] leading-[1.1] md:text-lg">{displayName(person)}</span>
                  <span className="text-xs text-ink-3 md:text-[11px]">{meta(person)}</span>
                </span>
                <span
                  aria-hidden="true"
                  className={`size-[22px] flex-none rounded-full md:hidden ${
                    on ? "border-[7px] border-accent" : "border-[1.5px] border-edge-3"
                  }`}
                />
              </button>
            );
          })}
          {filtered.length === 0 && <p className="py-4 text-sm text-ink-3">Takéto meno medzi žijúcimi nemáme.</p>}
        </div>
        {!query && !showAll && candidates.length > INITIAL_COUNT && (
          <button
            type="button"
            onClick={() => setShowAll(true)}
            className="mx-5 min-h-11 self-start text-sm text-ink-2 underline underline-offset-[3px] md:mx-0"
          >
            Zobraziť všetkých ({candidates.length})
          </button>
        )}

        <div className="fixed inset-x-0 bottom-0 z-10 flex flex-col gap-2.5 border-t border-edge bg-night px-5 pt-3.5 pb-[calc(24px+var(--safe-b))] md:static md:gap-6 md:border-0 md:bg-transparent md:p-0">
          {selected && (
            <div className="flex items-center gap-4 md:rounded-2xl md:bg-panel md:px-[18px] md:py-4">
              <svg width="40" height="40" viewBox="0 0 40 40" className="hidden flex-none md:block" aria-hidden="true">
                <circle cx="20" cy="20" r="16" fill="#E8B04B" opacity="0.15" />
                <circle cx="20" cy="20" r="6" fill="#E8B04B" />
                <circle cx="6" cy="8" r="2.5" fill="#F2EAD8" />
                <circle cx="34" cy="32" r="2.5" fill="#F2EAD8" />
                <path d="M8 10l7 6M32 30l-7-6" stroke="#9DA9E8" />
              </svg>
              <p className="text-[13px] leading-relaxed text-ink-2 md:text-[15px] md:text-ink" aria-live="polite">
                <span className="hidden md:inline">
                  V strede budete <span className="text-accent">{displayName(selected)}</span>
                  {preview.length > 0 ? ". " : "."}
                </span>
                {preview.map((item, position) => (
                  <span key={item.name}>
                    {position > 0 && ", "}
                    {item.name}
                    {item.verb}
                    <span className="text-accent">{item.relation}</span>
                  </span>
                ))}
                {preview.length > 0 && "."}
              </p>
            </div>
          )}
          <div className="flex flex-col-reverse gap-2.5 md:flex-row md:flex-wrap md:items-center md:justify-between md:gap-4">
            <button
              type="submit"
              className="min-h-11 text-sm text-ink-2 md:text-left md:underline md:underline-offset-[3px]"
            >
              Len sa pozerám{fallbackName && <span className="hidden md:inline"> · v strede bude {fallbackName}</span>}
            </button>
            {selected && (
              <button
                type="submit"
                name="personId"
                value={selected.id}
                className="min-h-[52px] rounded-card bg-accent px-6 text-[15px] font-semibold text-night hover:bg-[#f0bd5e]"
              >
                Pokračovať ako {firstName(selected)}
              </button>
            )}
          </div>
        </div>
      </section>
    </form>
  );
}

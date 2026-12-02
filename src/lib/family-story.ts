import { yearOf } from "./dates";
import { childrenOf, parentsOf, partnersOf, siblingsOf, type FamilyIndex } from "./family";
import { displayName, estimateBirthYears, firstName, lifeStatuses, needsName } from "./people";
import { findPlace, type Place } from "./places";
import { normalize } from "./text";

/**
 * Údaje pre časovú os a mapu sťahovania: kto patrí do „priamej línie“, pásy životov,
 * udalosti s miestami a trasy rodov (podľa otcovskej línie – Novákovci, Hudákovci…).
 */
export type Scope = "direct" | "all";

/** Priama línia: predkovia, vy, súrodenci, partneri, svokrovci a potomkovia. */
export function storyPeople(index: FamilyIndex, viewerId: number, scope: Scope): number[] {
  if (scope === "all") return index.graph.people.filter((person) => !needsName(person)).map((person) => person.id);
  const ids = new Set<number>([viewerId]);
  const up = (id: number) => {
    for (const parent of parentsOf(index, id)) {
      ids.add(parent);
      up(parent);
    }
  };
  const down = (id: number) => {
    for (const child of childrenOf(index, id)) {
      ids.add(child);
      down(child);
    }
  };
  up(viewerId);
  down(viewerId);
  for (const sibling of siblingsOf(index, viewerId)) ids.add(sibling);
  for (const { id } of partnersOf(index, viewerId)) {
    ids.add(id);
    for (const parent of parentsOf(index, id)) ids.add(parent);
  }
  return [...ids].filter((id) => !needsName(index.byId.get(id)!));
}

export type LifeBar = {
  id: number;
  start: number;
  end: number;
  /** Rok narodenia je len odhad (prerušovaný rámik). */
  fuzzyStart: boolean;
  /** Zosnulý bez roku úmrtia – pás sa vytratí. */
  openEnd: boolean;
  alive: boolean;
  weddings: number[];
  label: string;
};

const TYPICAL_LIFE = 70;

export function lifeBars(index: FamilyIndex, ids: number[], now = new Date().getFullYear()): LifeBar[] {
  const estimates = estimateBirthYears(index);
  const statuses = lifeStatuses(index);
  return ids
    .map((id) => {
      const person = index.byId.get(id)!;
      const birth = estimates.get(id);
      const status = statuses.get(id);
      const death = yearOf(person.deathText);
      const start = birth?.year ?? (death !== null ? death - TYPICAL_LIFE : null);
      if (start === null) return null;
      const alive = status === "alive";
      const end = alive ? now : (death ?? Math.min(now, start + TYPICAL_LIFE));
      const weddings = partnersOf(index, id)
        .filter(({ partnership }) => partnership.kind === "marriage")
        .map(({ partnership }) => yearOf(partnership.weddingText))
        .filter((year): year is number => year !== null);
      const birthYear = yearOf(person.birthText);
      const label = alive
        ? birthYear ? `nar. ${birthYear}${person.birthPlace ? `, ${person.birthPlace}` : ""}` : ""
        : birthYear || death ? `${birthYear ?? "?"} – ${death ?? "?"}` : "";
      return {
        id,
        start,
        end: Math.max(end, start + 1),
        fuzzyStart: birth?.estimated ?? true,
        openEnd: !alive && death === null,
        alive,
        weddings,
        label,
      };
    })
    .filter((bar): bar is LifeBar => bar !== null)
    .sort((left, right) => left.start - right.start || left.id - right.id);
}

export type StoryEvent = {
  year: number;
  kind: "birth" | "wedding" | "death";
  personIds: number[];
  text: string;
  placeText: string | null;
  place: Place | null;
};

const born = (female: boolean) => (female ? "Narodila sa" : "Narodil sa");
const died = (female: boolean) => (female ? "Zomrela" : "Zomrel");

export function storyEvents(index: FamilyIndex, ids: number[]): StoryEvent[] {
  const included = new Set(ids);
  const events: StoryEvent[] = [];
  for (const id of ids) {
    const person = index.byId.get(id)!;
    const female = person.gender === "Ž";
    const birth = yearOf(person.birthText);
    if (birth !== null) {
      events.push({ year: birth, kind: "birth", personIds: [id], text: `${born(female)} ${displayName(person)}`, placeText: person.birthPlace, place: findPlace(person.birthPlace) });
    }
    const death = yearOf(person.deathText);
    if (death !== null) {
      events.push({ year: death, kind: "death", personIds: [id], text: `${died(female)} ${displayName(person)}`, placeText: person.deathPlace, place: findPlace(person.deathPlace) });
    }
  }
  for (const partnership of index.graph.partnerships) {
    const year = yearOf(partnership.weddingText);
    if (year === null || partnership.kind !== "marriage" || !included.has(partnership.a) || !included.has(partnership.b)) continue;
    const a = index.byId.get(partnership.a)!;
    const b = index.byId.get(partnership.b)!;
    events.push({
      year,
      kind: "wedding",
      personIds: [a.id, b.id],
      text: `Sobáš: ${firstName(a)} a ${firstName(b)}`,
      placeText: partnership.weddingPlace,
      place: findPlace(partnership.weddingPlace),
    });
  }
  const order = { birth: 0, wedding: 1, death: 2 };
  return events.sort((left, right) => left.year - right.year || order[left.kind] - order[right.kind]);
}

/** Posledná udalosť do daného roku – nadpis nad osou počas prehrávania. */
export function eventAt(events: StoryEvent[], year: number) {
  let found: StoryEvent | undefined;
  for (const event of events) {
    if (event.year > year) break;
    found = event;
  }
  return found;
}

/** Koreň priezviska bez ženského tvaru: Hudáková → Hudák, Vlkovska → Vlkovsky. */
export function surnameRoot(surname: string) {
  const value = surname.trim();
  if (/ová$/.test(value)) return value.slice(0, -3);
  if (/[sc]k[aá]$/.test(value)) return `${value.slice(0, -1)}y`;
  return value;
}

/** Novák → Novákovci, Vlkovsky → Vlkovski. */
export function familyName(root: string) {
  if (/[sc]k[ýy]$/.test(root)) return `${root.slice(0, -1)}i`;
  return `${root}ovci`;
}

/**
 * Rod osoby podľa rodného priezviska (Jana Nováková, rod. Hudáková → Hudák). Žena bez zapísaného
 * rodného priezviska patrí k rodu otca (Katarína Tóthová → Novák).
 */
export function lineOf(index: FamilyIndex, id: number): string {
  const person = index.byId.get(id)!;
  if (person.birthSurname) return surnameRoot(person.birthSurname);
  const father = person.fatherId !== null ? index.byId.get(person.fatherId) : undefined;
  if (person.gender === "Ž" && father) return lineOf(index, father.id);
  return surnameRoot(person.surname);
}

/** Genitív pre nadpis: Novákovci → Novákovcov, Vlkovski → Vlkovskych. */
export function familyNameGenitive(label: string) {
  if (label.endsWith("ovci")) return `${label.slice(0, -1)}ov`;
  if (label.endsWith("ski") || label.endsWith("cki")) return `${label}ch`;
  return label;
}

export type Route = { line: string; label: string; stops: { year: number; place: Place; text: string }[] };

/**
 * Trasa každého rodu: miesta udalostí jeho členov v čase, bez opakovania toho istého miesta za sebou.
 * Najdlhšie trasy prvé, rod pozerajúceho vždy na prvom mieste.
 */
export function migrationRoutes(index: FamilyIndex, events: StoryEvent[], viewerId: number, limit = 4): Route[] {
  // Hudak a Hudák je ten istý rod – kľúč bez diakritiky, názov podľa najnovšieho zápisu.
  const lines = new Map<string, { label: string; stops: Route["stops"] }>();
  for (const event of events) {
    if (!event.place) continue;
    const root = lineOf(index, event.personIds[0]);
    if (!root) continue;
    const key = normalize(root);
    const line = lines.get(key) ?? { label: root, stops: [] };
    line.label = root;
    if (line.stops.at(-1)?.place.name !== event.place.name) line.stops.push({ year: event.year, place: event.place, text: event.text });
    lines.set(key, line);
  }
  const own = normalize(lineOf(index, viewerId));
  return [...lines]
    .sort(([left, a], [right, b]) => Number(right === own) - Number(left === own) || b.stops.length - a.stops.length)
    .slice(0, limit)
    .map(([key, line]) => ({ line: key, label: familyName(line.label), stops: line.stops }));
}

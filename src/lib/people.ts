import { yearOf } from "./dates";
import { childrenOf, parentsOf, partnersOf, type FamilyIndex, type Person } from "./family";
import { normalize } from "./text";
import type { SearchItem } from "./search";

const PLACEHOLDER_GIVEN = /^(\(neznám[ya]\)|\?+|)$/i;

/** Zástupné záznamy typu „(neznámy) Vlkovsky“ alebo „?“ – meno treba doplniť. */
type NameFields = Pick<Person, "givenName" | "surname" | "gender">;

export function needsName(person: Pick<Person, "givenName">) {
  return PLACEHOLDER_GIVEN.test(person.givenName.trim());
}

export function displayName(person: NameFields) {
  if (needsName(person)) {
    if (person.surname) return person.surname;
    return person.gender === "Ž" ? "neznáma" : "neznámy";
  }
  return [person.givenName, person.surname].filter(Boolean).join(" ");
}

/** Krstné meno pre krátke texty, napr. „Pokračovať ako Marián“. */
export function firstName(person: Person) {
  return needsName(person) ? displayName(person) : person.givenName.split(/\s+/)[0];
}

export function initials(person: Person) {
  const given = needsName(person) ? "" : person.givenName;
  const letters = [given, person.surname]
    .map((part) => part.replace(/[^\p{L}]/gu, "").charAt(0))
    .filter(Boolean)
    .join("");
  return letters.toUpperCase() || "?";
}

export type LifeStatus = "alive" | "deceased" | "unknown";

const GENERATION_YEARS = 28;
const DECEASED_IF_BORN_BEFORE = new Date().getFullYear() - 105;

/** Rok narodenia, alebo odhad podľa detí, partnera a rodičov (generácia ≈ 28 rokov). */
export function estimateBirthYears(index: FamilyIndex): Map<number, { year: number; estimated: boolean }> {
  const estimate = new Map<number, number>();
  const known = new Set<number>();
  for (const person of index.graph.people) {
    const year = yearOf(person.birthText);
    if (year !== null) {
      estimate.set(person.id, year);
      known.add(person.id);
    }
  }
  for (let pass = 0; pass < 8; pass++) {
    for (const person of index.graph.people) {
      if (estimate.has(person.id)) continue;
      const fromChildren = childrenOf(index, person.id)
        .map((id) => estimate.get(id))
        .filter((year): year is number => year !== undefined);
      const fromPartners = partnersOf(index, person.id)
        .map(({ id }) => estimate.get(id))
        .filter((year): year is number => year !== undefined);
      const fromParents = parentsOf(index, person.id)
        .map((id) => estimate.get(id))
        .filter((year): year is number => year !== undefined);
      if (fromChildren.length) estimate.set(person.id, Math.min(...fromChildren) - GENERATION_YEARS);
      else if (fromPartners.length) estimate.set(person.id, fromPartners[0]);
      else if (fromParents.length) estimate.set(person.id, Math.max(...fromParents) + GENERATION_YEARS);
    }
  }
  return new Map([...estimate].map(([id, year]) => [id, { year, estimated: !known.has(id) }]));
}

/**
 * Žije / zosnulý / chýbajú údaje. Kto nemá zapísaný dátum, dostane odhad roku narodenia
 * podľa detí a rodičov – prarodič bez dátumov je takmer iste zosnulý.
 */
export function lifeStatuses(index: FamilyIndex): Map<number, LifeStatus> {
  const estimate = estimateBirthYears(index);
  const result = new Map<number, LifeStatus>();
  for (const person of index.graph.people) {
    if (needsName(person)) result.set(person.id, "unknown");
    else if (person.deathText?.trim()) result.set(person.id, "deceased");
    else {
      const year = estimate.get(person.id)?.year;
      result.set(person.id, year !== undefined && year < DECEASED_IF_BORN_BEFORE ? "deceased" : "alive");
    }
  }
  return result;
}

/** „1936 – 2022“, „nar. 1945“, „1897 – ?“ */
export function lifespan(person: Person, status: LifeStatus) {
  const birth = yearOf(person.birthText);
  const death = yearOf(person.deathText);
  if (status === "alive") return birth ? `nar. ${birth}` : "";
  if (birth && death) return `${birth} – ${death}`;
  if (birth) return `${birth} – ?`;
  if (death) return `? – ${death}`;
  return "";
}

/** Rodné priezvisko, ak sa líši od terajšieho. */
export function maidenName(person: Person) {
  return person.birthSurname && person.birthSurname !== person.surname ? person.birthSurname : null;
}

export function buildSearchItems(index: FamilyIndex): SearchItem[] {
  const statuses = lifeStatuses(index);
  return index.graph.people
    .map((person) => {
      const name = displayName(person);
      const span = lifespan(person, statuses.get(person.id) ?? "alive");
      const place = person.birthPlace ?? person.deathPlace ?? "";
      const terms = [
        name,
        person.title,
        person.birthSurname,
        person.birthPlace,
        person.deathPlace,
        yearOf(person.birthText),
        yearOf(person.deathText),
        ...partnersOf(index, person.id).flatMap(({ partnership }) => [
          partnership.weddingPlace,
          yearOf(partnership.weddingText),
        ]),
      ]
        .filter(Boolean)
        .join(" ");
      return {
        id: person.id,
        name: needsName(person) ? `${name} · doplniť meno` : name,
        // Rodné priezvisko ukáže, prečo osoba vyhovuje (hľadanie „Novák“ nájde aj vydaté Novákové).
        meta: [maidenName(person) && `rod. ${maidenName(person)}`, span, place].filter(Boolean).join(" · "),
        terms: normalize(terms),
      };
    })
    .sort((left, right) => left.name.localeCompare(right.name, "sk"));
}

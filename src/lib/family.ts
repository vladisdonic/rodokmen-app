import { yearOf } from "./dates";

/**
 * Graf rodu, ktorý server pošle klientovi. Id sú `legacy_id` (krátke čísla do URL),
 * kontakty a adresy sem nepatria – tie sú len v detaile osoby.
 */
export type Gender = "M" | "Ž";

export type Person = {
  id: number;
  title: string | null;
  givenName: string;
  surname: string;
  birthSurname: string | null;
  gender: Gender | null;
  birthText: string | null;
  birthPlace: string | null;
  deathText: string | null;
  deathPlace: string | null;
  occupation: string | null;
  fatherId: number | null;
  motherId: number | null;
  photoCount: number;
  documentCount: number;
  /** Prvá fotka osoby na portrét (id média), ak nejaká je. */
  portraitId: string | null;
};

export type PartnershipKind = "marriage" | "partner";

export type Partnership = {
  id: string;
  a: number;
  b: number;
  kind: PartnershipKind;
  weddingText: string | null;
  weddingPlace: string | null;
};

export type FamilyGraph = {
  people: Person[];
  partnerships: Partnership[];
};

export type FamilyIndex = {
  graph: FamilyGraph;
  byId: Map<number, Person>;
  children: Map<number, number[]>;
  partners: Map<number, { id: number; partnership: Partnership }[]>;
};

export function indexFamily(graph: FamilyGraph): FamilyIndex {
  const byId = new Map(graph.people.map((person) => [person.id, person]));
  const children = new Map<number, number[]>();
  const partners = new Map<number, { id: number; partnership: Partnership }[]>();

  for (const person of graph.people) {
    for (const parentId of [person.fatherId, person.motherId]) {
      if (parentId === null || !byId.has(parentId)) continue;
      const list = children.get(parentId) ?? [];
      list.push(person.id);
      children.set(parentId, list);
    }
  }
  for (const list of children.values()) {
    list.sort((left, right) => sortKey(byId.get(left)) - sortKey(byId.get(right)));
  }
  for (const partnership of graph.partnerships) {
    if (!byId.has(partnership.a) || !byId.has(partnership.b)) continue;
    for (const [self, other] of [
      [partnership.a, partnership.b],
      [partnership.b, partnership.a],
    ]) {
      const list = partners.get(self) ?? [];
      list.push({ id: other, partnership });
      partners.set(self, list);
    }
  }

  return { graph, byId, children, partners };
}

function sortKey(person: Person | undefined) {
  return yearOf(person?.birthText) ?? 9999;
}

export function parentsOf(index: FamilyIndex, id: number): number[] {
  const person = index.byId.get(id);
  if (!person) return [];
  return [person.fatherId, person.motherId].filter(
    (parentId): parentId is number => parentId !== null && index.byId.has(parentId),
  );
}

export function childrenOf(index: FamilyIndex, id: number): number[] {
  return index.children.get(id) ?? [];
}

export function partnersOf(index: FamilyIndex, id: number) {
  return index.partners.get(id) ?? [];
}

/** Súrodenci vrátane nevlastných (stačí jeden spoločný rodič). */
export function siblingsOf(index: FamilyIndex, id: number): number[] {
  const result = new Set<number>();
  for (const parentId of parentsOf(index, id)) {
    for (const childId of childrenOf(index, parentId)) {
      if (childId !== id) result.add(childId);
    }
  }
  return [...result].sort(
    (left, right) => sortKey(index.byId.get(left)) - sortKey(index.byId.get(right)),
  );
}

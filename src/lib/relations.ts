import { UserError } from "./errors";
import { parentSlots } from "./parents";

/**
 * Prepojenie dvoch osôb, ktoré už v rodokmeni sú. Rovnaká logika beží v prehliadači (ukážka,
 * návrhy, chyba ešte pred odoslaním) aj na serveri (nad čerstvými dátami v transakcii).
 * Id sú `legacy_id`.
 */
export type LinkRelation = "father" | "mother" | "partner" | "child" | "sibling";

type LinkPerson = { id: number; gender: "M" | "Ž" | null; fatherId: number | null; motherId: number | null };
export type LinkGraph = { people: LinkPerson[]; partnerships: { a: number; b: number }[] };

export type ParentLink = { childId: number; slot: "father" | "mother"; parentId: number };

export type LinkPlan = {
  parentLinks: ParentLink[];
  partnership: { a: number; b: number } | null;
  /** Osoba bez zapísaného pohlavia, ktorá sa stáva otcom/matkou, ho dostane. */
  setGender: { id: number; gender: "M" | "Ž" } | null;
};

const slotOf = (key: string) => (key === "father_id" ? "father" : "mother");

function lookup(graph: LinkGraph) {
  const byId = new Map(graph.people.map((person) => [person.id, person]));
  const get = (id: number) => {
    const person = byId.get(id);
    if (!person) throw new UserError("Osoba neexistuje.");
    return person;
  };
  return { byId, get };
}

/** Všetci potomkovia osoby (deti, vnuci…), bez nej samotnej. */
export function descendantsOf(graph: LinkGraph, id: number): Set<number> {
  const children = new Map<number, number[]>();
  for (const person of graph.people) {
    for (const parentId of [person.fatherId, person.motherId]) {
      if (parentId === null) continue;
      children.set(parentId, [...(children.get(parentId) ?? []), person.id]);
    }
  }
  const result = new Set<number>();
  const queue = [...(children.get(id) ?? [])];
  while (queue.length > 0) {
    const next = queue.pop()!;
    if (result.has(next)) continue;
    result.add(next);
    queue.push(...(children.get(next) ?? []));
  }
  return result;
}

export const arePartners = (graph: LinkGraph, a: number, b: number) =>
  graph.partnerships.some((pair) => (pair.a === a && pair.b === b) || (pair.a === b && pair.b === a));

/**
 * Čo sa zmení, keď `existingId` zapíšeme ako `relation` osoby `anchorId`. Pri čomkoľvek
 * sporné (obsadený rodič, nesedí pohlavie, niekto by bol sám sebe predkom) vyhodí UserError.
 */
export function planLink(
  graph: LinkGraph,
  anchorId: number,
  relation: LinkRelation,
  existingId: number,
  otherParentId?: number,
): LinkPlan {
  const { get } = lookup(graph);
  const anchor = get(anchorId);
  const existing = get(existingId);
  if (anchorId === existingId) throw new UserError("Osobu nemožno prepojiť samu so sebou.");

  const plan: LinkPlan = { parentLinks: [], partnership: null, setGender: null };

  if (relation === "partner") {
    if (arePartners(graph, anchorId, existingId)) throw new UserError("Títo dvaja už sú zapísaní ako pár.");
    if (descendantsOf(graph, anchorId).has(existingId) || descendantsOf(graph, existingId).has(anchorId)) {
      throw new UserError("Rodič a jeho potomok nemôžu byť zapísaní ako pár – skontrolujte, koho prepájate.");
    }
    plan.partnership = { a: anchorId, b: existingId };
    return plan;
  }

  if (relation === "father" || relation === "mother") {
    const gender = relation === "father" ? "M" : "Ž";
    const current = relation === "father" ? anchor.fatherId : anchor.motherId;
    if (current === existingId) throw new UserError(`Už je zapísaný/á ako ${relation === "father" ? "otec" : "matka"}.`);
    if (current !== null) throw new UserError(relation === "father" ? "Otec je už zapísaný." : "Matka je už zapísaná.");
    if (existing.gender && existing.gender !== gender) {
      throw new UserError(relation === "father" ? "Vybraná osoba je žena – nemôže byť otcom." : "Vybraná osoba je muž – nemôže byť matkou.");
    }
    if (!existing.gender) plan.setGender = { id: existingId, gender };
    plan.parentLinks.push({ childId: anchorId, slot: relation, parentId: existingId });
  } else if (relation === "child") {
    const other = otherParentId ? get(otherParentId) : null;
    if (other && other.id === existingId) throw new UserError("Dieťa nemôže byť zároveň svojím rodičom.");
    const slots = parentSlots(
      { id: String(anchor.id), gender: anchor.gender },
      other ? { id: String(other.id), gender: other.gender } : null,
    );
    for (const [key, parentId] of Object.entries(slots)) {
      plan.parentLinks.push({ childId: existingId, slot: slotOf(key), parentId: Number(parentId) });
    }
  } else {
    // Súrodenec = tí istí rodičia ako osoba, ku ktorej ho pridávame.
    if (anchor.fatherId === null && anchor.motherId === null) {
      throw new UserError("Súrodenca spájajú spoloční rodičia – najprv pridajte otca alebo matku.", "needs-parent");
    }
    if (anchor.fatherId !== null) plan.parentLinks.push({ childId: existingId, slot: "father", parentId: anchor.fatherId });
    if (anchor.motherId !== null) plan.parentLinks.push({ childId: existingId, slot: "mother", parentId: anchor.motherId });
  }

  plan.parentLinks = plan.parentLinks.filter((link) => {
    const child = get(link.childId);
    const current = link.slot === "father" ? child.fatherId : child.motherId;
    if (current === link.parentId) return false;
    if (current !== null) {
      throw new UserError(
        link.slot === "father" ? "Vybraná osoba už má zapísaného iného otca." : "Vybraná osoba už má zapísanú inú matku.",
      );
    }
    return true;
  });
  if (plan.parentLinks.length === 0) throw new UserError("Toto prepojenie už v rodokmeni je.");

  for (const link of plan.parentLinks) {
    if (link.parentId === link.childId || descendantsOf(graph, link.childId).has(link.parentId)) {
      throw new UserError("Takto by bol niekto sám sebe predkom – skontrolujte, koho prepájate.");
    }
  }
  return plan;
}

/** Graf po prepojení – pre ukážku vzťahu pred uložením. */
export function applyLink<G extends LinkGraph>(graph: G, plan: LinkPlan): G {
  const people = graph.people.map((person) => {
    let next = person;
    for (const link of plan.parentLinks) {
      if (link.childId === person.id) next = { ...next, [link.slot === "father" ? "fatherId" : "motherId"]: link.parentId };
    }
    if (plan.setGender?.id === person.id) next = { ...next, gender: plan.setGender.gender };
    return next;
  });
  const partnerships = plan.partnership
    ? [...graph.partnerships, { id: "preview", kind: "marriage", weddingText: null, weddingPlace: null, ...plan.partnership }]
    : graph.partnerships;
  return { ...graph, people, partnerships } as G;
}

const tryPlan = (...args: Parameters<typeof planLink>) => {
  try {
    planLink(...args);
    return true;
  } catch {
    return false;
  }
};

/**
 * Najpravdepodobnejšie existujúce osoby pre daný vzťah – zobrazia sa ako návrhy na jedno ťuknutie.
 * Napr. partner = ten, s kým má osoba spoločné dieťa; otec = partner matky.
 */
export function suggestLinks(graph: LinkGraph, anchorId: number, relation: LinkRelation, otherParentId?: number): number[] {
  const { byId } = lookup(graph);
  const anchor = byId.get(anchorId);
  if (!anchor) return [];
  const partnersOf = (id: number) =>
    graph.partnerships.flatMap((pair) => (pair.a === id ? [pair.b] : pair.b === id ? [pair.a] : []));
  const candidates: number[] = [];

  if (relation === "partner") {
    candidates.push(...coParentsWithoutPartnership(graph, anchorId).map((item) => item.otherId));
  } else if (relation === "father" || relation === "mother") {
    const otherParent = relation === "father" ? anchor.motherId : anchor.fatherId;
    if (otherParent !== null) candidates.push(...partnersOf(otherParent));
    // Druhý rodič súrodencov (napr. otec brata, ktorý má tú istú matku).
    for (const person of graph.people) {
      if (person.id === anchorId) continue;
      const sharesOther = otherParent !== null && (relation === "father" ? person.motherId : person.fatherId) === otherParent;
      const parent = relation === "father" ? person.fatherId : person.motherId;
      if (sharesOther && parent !== null) candidates.push(parent);
    }
  } else if (relation === "child") {
    // Deti partnerov (alebo zvoleného druhého rodiča), ktoré túto osobu ešte nemajú za rodiča.
    const others = otherParentId ? [otherParentId] : partnersOf(anchorId);
    for (const person of graph.people) {
      if (others.some((other) => person.fatherId === other || person.motherId === other)) candidates.push(person.id);
    }
  }

  return [...new Set(candidates)].filter((id) => id !== anchorId && tryPlan(graph, anchorId, relation, id, otherParentId));
}

/** Ľudia, s ktorými má osoba spoločné dieťa, ale nie sú zapísaní ako pár. */
export function coParentsWithoutPartnership(graph: LinkGraph, id: number): { otherId: number; childIds: number[] }[] {
  const result = new Map<number, number[]>();
  for (const person of graph.people) {
    const other = person.fatherId === id ? person.motherId : person.motherId === id ? person.fatherId : null;
    if (other === null || other === id || arePartners(graph, id, other)) continue;
    result.set(other, [...(result.get(other) ?? []), person.id]);
  }
  return [...result].map(([otherId, childIds]) => ({ otherId, childIds }));
}

export type UnlinkRelation = "father" | "mother" | "partner" | "child";

export type UnlinkPlan = { kind: "parent"; childId: number; slot: "father" | "mother" } | { kind: "partnership"; a: number; b: number };

/**
 * Odpojenie väzby medzi osobou a `otherId` – nikoho nemaže, len zruší väzbu (dá sa vrátiť v histórii).
 * Ak väzba medzitým zmizla, radšej chyba, než odpojiť niečo iné.
 */
export function planUnlink(graph: LinkGraph, personId: number, relation: UnlinkRelation, otherId: number): UnlinkPlan {
  const { get } = lookup(graph);
  const person = get(personId);
  const gone = new UserError("Táto väzba už v rodokmeni nie je – obnovte stránku.");

  if (relation === "partner") {
    if (!arePartners(graph, personId, otherId)) throw gone;
    return { kind: "partnership", a: personId, b: otherId };
  }
  if (relation === "father" || relation === "mother") {
    if ((relation === "father" ? person.fatherId : person.motherId) !== otherId) throw gone;
    return { kind: "parent", childId: personId, slot: relation };
  }
  const child = get(otherId);
  if (child.fatherId === personId) return { kind: "parent", childId: otherId, slot: "father" };
  if (child.motherId === personId) return { kind: "parent", childId: otherId, slot: "mother" };
  throw gone;
}

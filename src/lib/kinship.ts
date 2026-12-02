import {
  childrenOf,
  indexFamily,
  parentsOf,
  partnersOf,
  type FamilyGraph,
  type FamilyIndex,
  type Gender,
  type PartnershipKind,
} from "./family";

/**
 * Slovenské pomenovanie príbuzenstva počítané za behu z rodičov a partnerstiev.
 * Terminológia je doladená podľa stĺpca „Vzťah k“ v hárku Osoby (pozri kinship.test.ts):
 * napr. manžel sestry (nie švagor), dcéra bratranca/sesternice, manžel dcéry.
 */

/** `head` sa skloňuje (genitív pre „manžel tety“), `tail` ostáva rovnaký. */
type Term = { head: string; headGen: string; tail: string };

type Forms = [nominative: string, genitive: string];

const term = ([head, headGen]: Forms, tail = ""): Term => ({ head, headGen, tail });
const nominative = (value: Term) => value.head + value.tail;
const genitive = (value: Term) => value.headGen + value.tail;
const pra = (count: number) => "pra".repeat(Math.max(0, count));

function byGender(gender: Gender | null, male: Forms, female: Forms, neutral: Forms): Forms {
  if (gender === "M") return male;
  if (gender === "Ž") return female;
  return neutral;
}

function ancestorForms(depth: number, gender: Gender | null): Forms {
  if (depth === 1) return byGender(gender, ["otec", "otca"], ["matka", "matky"], ["rodič", "rodiča"]);
  if (depth === 2)
    return byGender(
      gender,
      ["starý otec", "starého otca"],
      ["stará mama", "starej mamy"],
      ["starý rodič", "starého rodiča"],
    );
  if (depth === 3)
    return byGender(
      gender,
      ["prastarý otec", "prastarého otca"],
      ["prastará mama", "prastarej mamy"],
      ["prastarý rodič", "prastarého rodiča"],
    );
  const p = pra(depth - 3);
  return byGender(
    gender,
    [`${p}pradedo`, `${p}pradeda`],
    [`${p}prababka`, `${p}prababky`],
    [`${p}prarodič`, `${p}prarodiča`],
  );
}

function descendantForms(depth: number, gender: Gender | null): Forms {
  if (depth === 1) return byGender(gender, ["syn", "syna"], ["dcéra", "dcéry"], ["dieťa", "dieťaťa"]);
  const p = pra(depth - 2);
  return byGender(
    gender,
    [`${p}vnuk`, `${p}vnuka`],
    [`${p}vnučka`, `${p}vnučky`],
    [`${p}vnúča`, `${p}vnúčaťa`],
  );
}

function olderGeneration(removal: number) {
  if (removal === 1) return "rodiča";
  return `${pra(removal - 2)}starého rodiča`;
}

/**
 * Pokrvný vzťah podľa vzdialenosti k najbližšiemu spoločnému predkovi:
 * `up` krokov od osoby, z ktorej sa pozeráme, `down` krokov k druhej osobe.
 */
function bloodTerm(up: number, down: number, gender: Gender | null, viaFather: boolean): Term {
  if (down === 0) return term(ancestorForms(up, gender));
  if (up === 0) return term(descendantForms(down, gender));

  if (up === 1 && down === 1)
    return term(byGender(gender, ["brat", "brata"], ["sestra", "sestry"], ["súrodenec", "súrodenca"]));

  if (up === 1) {
    const p = pra(down - 2);
    return term(
      byGender(
        gender,
        [`${p}synovec`, `${p}synovca`],
        [`${p}neter`, `${p}netere`],
        [`${p}synovec/neter`, `${p}synovca/netere`],
      ),
    );
  }

  if (down === 1) {
    if (up === 2) {
      const male: Forms = viaFather ? ["strýko", "strýka"] : ["ujo", "uja"];
      return term(byGender(gender, male, ["teta", "tety"], ["súrodenec rodiča", "súrodenca rodiča"]));
    }
    const p = pra(up - 2);
    return term(
      byGender(
        gender,
        [`${p}strýko`, `${p}strýka`],
        [`${p}teta`, `${p}tety`],
        [`${p}strýko/${p}teta`, `${p}strýka/${p}tety`],
      ),
    );
  }

  const degree = Math.min(up, down) - 1;
  const degreeText = degree >= 2 ? ` ${degree}. stupňa` : "";
  const removal = up - down;
  const cousin = byGender(
    gender,
    ["bratranec", "bratranca"],
    ["sesternica", "sesternice"],
    ["bratranec/sesternica", "bratranca/sesternice"],
  );

  if (removal === 0) return term(cousin, degreeText);
  if (removal > 0) return term(cousin, `${degreeText} ${olderGeneration(removal)}`);
  return term(descendantForms(-removal, gender), ` bratranca/sesternice${degreeText}`);
}

function partnerForms(gender: Gender | null, kind: PartnershipKind): Forms {
  if (kind === "partner")
    return byGender(gender, ["partner", "partnera"], ["partnerka", "partnerky"], ["partner", "partnera"]);
  return byGender(gender, ["manžel", "manžela"], ["manželka", "manželky"], ["manžel", "manžela"]);
}

type Ancestry = Map<number, { depth: number; via: number | null }>;

/** Predkovia sa počítajú raz na graf – súhvezdie pýta vzťah ku každej osobe. */
const ancestryCache = new WeakMap<FamilyIndex, Map<number, Ancestry>>();

function ancestryCacheFor(index: FamilyIndex) {
  let cache = ancestryCache.get(index);
  if (!cache) {
    cache = new Map();
    ancestryCache.set(index, cache);
  }
  return cache;
}

/** Predkovia aj s vlastnou osobou (hĺbka 0) a rodičom, cez ktorého sa k nim prišlo. */
function ancestry(index: FamilyIndex, id: number, cache: Map<number, Ancestry>): Ancestry {
  const cached = cache.get(id);
  if (cached) return cached;
  const result: Ancestry = new Map([[id, { depth: 0, via: null }]]);
  const queue = [id];
  while (queue.length > 0) {
    const current = queue.shift()!;
    const { depth, via } = result.get(current)!;
    for (const parentId of parentsOf(index, current)) {
      if (result.has(parentId)) continue;
      result.set(parentId, { depth: depth + 1, via: via ?? parentId });
      queue.push(parentId);
    }
  }
  cache.set(id, result);
  return result;
}

type Blood = { up: number; down: number; term: Term };

function blood(index: FamilyIndex, fromId: number, toId: number, cache: Map<number, Ancestry>): Blood | null {
  const from = ancestry(index, fromId, cache);
  const to = ancestry(index, toId, cache);
  let best: { up: number; down: number; via: number | null } | null = null;
  for (const [ancestorId, { depth, via }] of from) {
    const other = to.get(ancestorId);
    if (!other) continue;
    const candidate = { up: depth, down: other.depth, via };
    if (!best || candidate.up + candidate.down < best.up + best.down) best = candidate;
  }
  if (!best) return null;
  const fromPerson = index.byId.get(fromId);
  const gender = index.byId.get(toId)?.gender ?? null;
  const viaFather = best.via !== null && best.via === fromPerson?.fatherId;
  return { ...best, term: bloodTerm(best.up, best.down, gender, viaFather) };
}

function closest<T extends { distance: number }>(candidates: T[]): T | null {
  return candidates.reduce<T | null>((best, item) => (!best || item.distance < best.distance ? item : best), null);
}

/** Vzťah osoby `toId` k osobe `fromId` ako ho vidí `fromId`, inak „bez väzby“. */
function describe(index: FamilyIndex, fromId: number, toId: number): Term | null {
  if (fromId === toId) return term(["ja", "mňa"]);
  const cache = ancestryCacheFor(index);
  const gender = index.byId.get(toId)?.gender ?? null;

  const direct = blood(index, fromId, toId, cache);
  if (direct) return direct.term;

  const ownPartner = partnersOf(index, fromId).find((partner) => partner.id === toId);
  if (ownPartner) return term(partnerForms(gender, ownPartner.partnership.kind));

  // Partner pokrvného príbuzného: manžel tety, manželka bratranca, partnerka syna.
  const partnerOfRelative = closest(
    partnersOf(index, toId).flatMap(({ id, partnership }) => {
      const relation = blood(index, fromId, id, cache);
      if (!relation) return [];
      const value = term(partnerForms(gender, partnership.kind), ` ${genitive(relation.term)}`);
      return [{ distance: relation.up + relation.down, value }];
    }),
  );
  if (partnerOfRelative) return partnerOfRelative.value;

  // Príbuzní partnera: svokor, švagor, neter manželky – a ich partneri.
  const viaPartner = (personId: number) =>
    closest(
      partnersOf(index, fromId).flatMap(({ id: partnerId, partnership }) => {
        if (personId === partnerId) return [];
        const relation = blood(index, partnerId, personId, cache);
        if (!relation) return [];
        const personGender = index.byId.get(personId)?.gender ?? null;
        const partnerGender = index.byId.get(partnerId)?.gender ?? null;
        let value: Term;
        if (relation.up === 1 && relation.down === 0) {
          value = term(byGender(personGender, ["svokor", "svokra"], ["svokra", "svokry"], ["svokor/svokra", "svokra/svokry"]));
        } else if (relation.up === 1 && relation.down === 1) {
          value = term(
            byGender(personGender, ["švagor", "švagra"], ["švagriná", "švagrinej"], ["švagor/švagriná", "švagra/švagrinej"]),
          );
        } else {
          const owner = genitive(term(partnerForms(partnerGender, partnership.kind)));
          value = { ...relation.term, tail: `${relation.term.tail} ${owner}` };
        }
        return [{ distance: relation.up + relation.down, value }];
      }),
    );

  const partnersRelative = viaPartner(toId);
  if (partnersRelative) return partnersRelative.value;

  const partnerOfPartnersRelative = closest(
    partnersOf(index, toId).flatMap(({ id, partnership }) => {
      if (id === fromId) return [];
      const relation = viaPartner(id);
      if (!relation) return [];
      return [{ distance: relation.distance, value: term(partnerForms(gender, partnership.kind), ` ${genitive(relation.value)}`) }];
    }),
  );
  if (partnerOfPartnersRelative) return partnerOfPartnersRelative.value;

  // Svat a svatka: rodičia partnera môjho dieťaťa.
  const isInLaw = childrenOf(index, fromId).some((childId) =>
    partnersOf(index, childId).some((partner) => parentsOf(index, partner.id).includes(toId)),
  );
  if (isInLaw) return term(byGender(gender, ["svat", "svata"], ["svatka", "svatky"], ["svat", "svata"]));

  return null;
}

function toIndex(source: FamilyIndex | FamilyGraph): FamilyIndex {
  return "byId" in source ? source : indexFamily(source);
}

export const NO_RELATION = "bez väzby";

export function relationship(fromId: number, toId: number, source: FamilyIndex | FamilyGraph): string {
  const value = describe(toIndex(source), fromId, toId);
  return value ? nominative(value) : NO_RELATION;
}

/** „váš otec“, „vaša neter“ – pre panel osoby. */
export function relationshipToViewer(fromId: number, toId: number, source: FamilyIndex | FamilyGraph): string {
  if (fromId === toId) return "vy";
  const index = toIndex(source);
  const text = relationship(fromId, toId, index);
  if (text === NO_RELATION) return text;
  const gender = index.byId.get(toId)?.gender;
  if (text.startsWith("dieťa") || text.startsWith("vnúča")) return `vaše ${text}`;
  if (gender === "M") return `váš ${text}`;
  if (gender === "Ž") return `vaša ${text}`;
  return text;
}

/**
 * Najkratšia cesta medzi dvoma osobami cez rodičov, deti a partnerov
 * (pre zvýraznenie „Ako sme príbuzní“). Prednosť majú pokrvné väzby.
 */
export function kinshipPath(fromId: number, toId: number, source: FamilyIndex | FamilyGraph): number[] | null {
  const index = toIndex(source);
  if (!index.byId.has(fromId) || !index.byId.has(toId)) return null;
  const previous = walk(index, fromId, toId);
  if (!previous.has(toId)) return null;
  const path: number[] = [];
  for (let step: number | null = toId; step !== null; step = previous.get(step)?.from ?? null) path.unshift(step);
  return path;
}

/** Počet krokov ku každej dosiahnuteľnej osobe jedným prehľadaním (napr. na zoradenie podľa blízkosti). */
export function kinshipDistances(fromId: number, source: FamilyIndex | FamilyGraph): Map<number, number> {
  const index = toIndex(source);
  if (!index.byId.has(fromId)) return new Map();
  return new Map([...walk(index, fromId)].map(([id, { depth }]) => [id, depth]));
}

/** Prehľadávanie do šírky cez rodičov, deti a partnerov, voliteľne so zastavením pri cieli. */
function walk(index: FamilyIndex, fromId: number, stopAt?: number) {
  const visited = new Map<number, { from: number | null; depth: number }>([[fromId, { from: null, depth: 0 }]]);
  const queue = [fromId];
  while (queue.length > 0) {
    const current = queue.shift()!;
    if (current === stopAt) break;
    const depth = visited.get(current)!.depth + 1;
    const neighbours = [
      ...parentsOf(index, current),
      ...childrenOf(index, current),
      ...partnersOf(index, current).map((partner) => partner.id),
    ];
    for (const next of neighbours) {
      if (visited.has(next)) continue;
      visited.set(next, { from: current, depth });
      queue.push(next);
    }
  }
  return visited;
}

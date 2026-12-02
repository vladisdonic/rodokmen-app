import { childrenOf, parentsOf, partnersOf, siblingsOf, type FamilyIndex } from "./family";

/** Ako je osoba pripojená k osobe bližšie k stredu (určuje štýl čiary). */
export type EdgeKind = "parent" | "partner" | "child" | "sibling";

export type LayoutNode = {
  id: number;
  ring: number;
  /** Uhol v stupňoch, 0 = vpravo, 90 = dole (súradnice SVG). */
  angle: number;
  x: number;
  y: number;
  from: number | null;
  kind: EdgeKind | null;
  /** Priami predkovia a potomkovia stredu (ich mená sú vidieť aj z diaľky). */
  direct: boolean;
};

export type ConstellationLayout = {
  nodes: LayoutNode[];
  byId: Map<number, LayoutNode>;
  maxRing: number;
  /** Najvzdialenejšia dráha s predkami (pre „ďalšie generácie pri oddialení“). */
  maxAncestorRing: number;
  /**
   * Manželské páry, ktoré strom rozloženia nespojil (oboch manželov pripojila čiara k dieťaťu
   * alebo inému príbuznému) – každá osoba má v strome len jednu čiaru, preto sa kreslia zvlášť.
   */
  partnerLinks: [number, number][];
};

const RING_RADII = [0, 150, 280, 400, 520];
const OUTER_STEP = 110;
/** Vzdialenosť partnera od manžela/manželky na tej istej dráhe. */
const PARTNER_GAP = 46;

export function ringRadius(ring: number) {
  return ring < RING_RADII.length ? RING_RADII[ring] : RING_RADII.at(-1)! + (ring - RING_RADII.length + 1) * OUTER_STEP;
}

/** Prvá dráha v smere hodinových ručičiek: rodičia hore, partneri vpravo, deti dole, súrodenci vľavo. */
const FIRST_RING_ORDER: EdgeKind[] = ["parent", "partner", "child", "sibling"];
/** Miesta osôb na prvej dráhe ako v návrhu, nezávisle od veľkosti ich vetiev. */
const FIRST_RING_SLOTS: Record<EdgeKind, [number, number]> = {
  parent: [-150, -30],
  partner: [-30, 30],
  child: [30, 150],
  sibling: [150, 210],
};
const MIN_GROUP_SPAN = 30;
const GROUP_GAP = 8;

/**
 * Výseky vetiev prvej dráhy pre vonkajšie dráhy podľa ich veľkosti, rodičia vždy centrovaní hore.
 * Prázdne skupiny miesto neberú.
 */
function firstRingSectors(groupWeights: Map<EdgeKind, number>) {
  const present = FIRST_RING_ORDER.filter((kind) => (groupWeights.get(kind) ?? 0) > 0);
  const free = 360 - GROUP_GAP * present.length - MIN_GROUP_SPAN * present.length;
  const shares = present.map((kind) => groupWeights.get(kind)!);
  const total = shares.reduce((sum, share) => sum + share, 0);
  const spans = new Map(present.map((kind, position) => [kind, MIN_GROUP_SPAN + (free * shares[position]) / total]));

  const sectors = new Map<EdgeKind, [number, number]>();
  const first = present[0];
  if (!first) return sectors;
  // Prvá prítomná skupina (zvyčajne rodičia) je centrovaná na −90°, ostatné nasledujú.
  const anchor = first === "parent" ? -90 : first === "partner" ? 0 : first === "child" ? 90 : 180;
  let cursor = anchor - spans.get(first)! / 2;
  for (const kind of present) {
    const span = spans.get(kind)!;
    sectors.set(kind, [cursor, cursor + span]);
    cursor += span + GROUP_GAP;
  }
  return sectors;
}

/** Smer, ktorým „chce“ ísť osoba od svojho príbuzného na vnútornej dráhe. */
function preferredOffset(kind: EdgeKind, x: number, order: number, count: number, isFather: boolean) {
  const spread = (order - (count - 1) / 2) * 14;
  const away = x < 0 ? -1 : 1;
  switch (kind) {
    case "parent":
      return { dx: isFather ? -12 : 12, dy: -40 };
    case "child":
      return { dx: spread, dy: 40 };
    case "sibling":
      return { dx: away * 40, dy: spread * 0.3 };
    case "partner":
      return { dx: away * 40, dy: 6 };
  }
}

const toRad = (degrees: number) => (degrees * Math.PI) / 180;
/** Zaokrúhlené, aby server aj prehliadač vypočítali rovnaké súradnice (hydratácia). */
const round = (value: number, precision = 100) => Math.round(value * precision) / precision;

/** Stred, jeho predkovia (len cez rodičov) a potomkovia (len cez deti). */
function isDirectLine(from: LayoutNode | null, kind: EdgeKind | null) {
  if (!from) return true;
  if (!from.direct || (kind !== "parent" && kind !== "child")) return false;
  return from.kind === null || from.kind === kind;
}

function normalizeAround(angle: number, middle: number) {
  let value = angle - middle;
  while (value > 180) value -= 360;
  while (value <= -180) value += 360;
  return value;
}

/** Deterministické „náhodné“ číslo 0–1 pre osobu, rovnaké na serveri aj v prehliadači. */
function noise(id: number, salt: number) {
  let hash = (Math.imul(id, 2654435761) + Math.imul(salt, 40503)) >>> 0;
  hash = Math.imul(hash ^ (hash >>> 15), 2246822519) >>> 0;
  hash = (hash ^ (hash >>> 13)) >>> 0;
  return (hash % 10000) / 10000;
}

/**
 * Najmenší oblúk medzi susedmi na dráhe – do 3. dráhy sú v Detaile kruhy s iniciálami (priemer 30),
 * ktoré sa pri vstupe do Detailu zmenšia, ďalej len body.
 */
export const minNeighbourArc = (ring: number) => (ring <= 3 ? 24 : 14);
/** Ako ďaleko od kružnice dráhy je hviezda (podiel medzery medzi dráhami) – dráha je pás, nie šnúrka. */
export const BAND_WIDTH = 0.16;

/**
 * Rozostúpi uhly jednej dráhy aspoň o `gap` stupňov s čo najmenším posunom a bez zmeny poradia
 * (izotonická regresia, pool adjacent violators). Kruh sa rozreže v najväčšej medzere.
 */
export function spreadAngles(angles: number[], gap: number): number[] {
  const normalized = angles.map((angle) => normalizeAround(angle, 0));
  const count = normalized.length;
  if (count < 2) return normalized;
  const step = Math.min(gap, 360 / count);
  const order = normalized.map((_, position) => position).sort((left, right) => normalized[left] - normalized[right]);
  const sorted = order.map((position) => normalized[position]);
  let cut = 0;
  let widest = -1;
  sorted.forEach((angle, position) => {
    const space = (position === count - 1 ? sorted[0] + 360 : sorted[position + 1]) - angle;
    if (space > widest) {
      widest = space;
      cut = (position + 1) % count;
    }
  });
  const unwrapped = sorted.map((_, offset) => sorted[(cut + offset) % count] + (cut + offset >= count ? 360 : 0));

  // Po odčítaní k·step stačí, aby hodnoty neklesali; porušujúce susedné bloky sa spriemerujú.
  const blocks: { sum: number; size: number }[] = [];
  unwrapped.forEach((angle, offset) => {
    blocks.push({ sum: angle - offset * step, size: 1 });
    while (blocks.length > 1 && blocks.at(-2)!.sum / blocks.at(-2)!.size > blocks.at(-1)!.sum / blocks.at(-1)!.size) {
      const last = blocks.pop()!;
      blocks.at(-1)!.sum += last.sum;
      blocks.at(-1)!.size += last.size;
    }
  });
  let fitted = blocks.flatMap((block) => Array<number>(block.size).fill(block.sum / block.size));
  // Krajné uzly by sa stretli cez rez – celá dráha sa rozloží rovnomerne.
  if (fitted.at(-1)! - fitted[0] > 360 - count * step) {
    const mean = unwrapped.reduce((sum, angle, offset) => sum + angle - offset * step, 0) / count;
    fitted = fitted.map(() => mean);
  }

  const result = [...normalized];
  fitted.forEach((value, offset) => {
    result[order[(cut + offset) % count]] = normalizeAround(value + offset * step, 0);
  });
  return result;
}

/**
 * Hviezdy od 2. dráhy rozostúpi po dráhe so zachovaným poradím (čiary vetiev sa nekrížia) a každú
 * trochu posunie nad alebo pod kružnicu, aby dráha pôsobila ako pás hviezd. Stred a 1. dráha ostávajú.
 * Zvnútra von: osoba sa najprv posunie spolu so svojím príbuzným bližšie k stredu, aby jej vetva ostala pri ňom.
 */
function spreadIntoBands(nodes: LayoutNode[]) {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const byRing = new Map<number, LayoutNode[]>();
  for (const node of nodes) byRing.set(node.ring, [...(byRing.get(node.ring) ?? []), node]);
  const shift = new Map<number, number>();
  for (const ring of [...byRing.keys()].filter((ring) => ring >= 2).sort((left, right) => left - right)) {
    const ringNodes = byRing.get(ring)!;
    const inherited = new Map<number, number>();
    for (const node of ringNodes) if (byId.get(node.from!)!.ring < ring) inherited.set(node.id, shift.get(node.from!) ?? 0);
    // Partneri na tej istej dráhe idú do rozostupovania ako súvislá skupina s manželom/manželkou
    // (rovnaký uhol, poradie podľa strany), aby medzi nich nevkĺzol nikto iný a ostali susedmi.
    const sameRingSpouse = (node: LayoutNode) => {
      const spouse = node.kind === "partner" ? byId.get(node.from!)! : undefined;
      return spouse && spouse.ring === ring ? spouse : undefined;
    };
    const partnersOf = new Map<number, LayoutNode[]>();
    for (const node of ringNodes) {
      const spouse = sameRingSpouse(node);
      if (spouse) partnersOf.set(spouse.id, [...(partnersOf.get(spouse.id) ?? []), node]);
    }
    const sequence: { node: LayoutNode; angle: number }[] = [];
    const addGroup = (node: LayoutNode, angle: number) => {
      const partners = partnersOf.get(node.id) ?? [];
      const onLeft = (partner: LayoutNode) => normalizeAround(partner.angle - node.angle, 0) < 0;
      // Vľavo v opačnom poradí, aby prvý partner stál hneď pri manželovi/manželke.
      for (const partner of partners.filter(onLeft).reverse()) addGroup(partner, angle);
      sequence.push({ node, angle });
      for (const partner of partners.filter((partner) => !onLeft(partner))) addGroup(partner, angle);
    };
    for (const node of ringNodes) if (!sameRingSpouse(node)) addGroup(node, node.angle + inherited.get(node.id)!);
    const gap = (minNeighbourArc(ring) / ringRadius(ring)) * (180 / Math.PI);
    // spreadAngles zachová pri rovnakých uhloch poradie zo vstupu.
    const spread = spreadAngles(sequence.map(({ angle }) => angle), gap);
    const positions = new Map(sequence.map(({ node }, position) => [node.id, position]));
    const angles = ringNodes.map((node) => spread[positions.get(node.id)!]);
    ringNodes.forEach((node, position) => {
      shift.set(node.id, normalizeAround(angles[position] - node.angle, 0));
      // Partner na tej istej dráhe je v páse v rovnakej výške ako manžel/manželka.
      const spouse = node.kind === "partner" ? byId.get(node.from!) : undefined;
      const seed = spouse && spouse.ring === ring ? spouse.id : node.id;
      const radius = ringRadius(ring) + (noise(seed, 1) - 0.5) * 2 * BAND_WIDTH * (ringRadius(ring) - ringRadius(ring - 1));
      node.angle = round(angles[position]);
      node.x = round(Math.cos(toRad(angles[position])) * radius);
      node.y = round(Math.sin(toRad(angles[position])) * radius);
    });
  }
}

/**
 * Radiálne rozloženie okolo osoby v strede. Strom ciest sa stavia prehľadávaním do šírky
 * (rodičia, partneri, súrodenci, deti), dráha = počet krokov od stredu a každá osoba
 * dostane výsek svojho príbuzného úmerný počtu ľudí, ktorí z nej ďalej vychádzajú.
 */
export function layoutConstellation(index: FamilyIndex, centerId: number): ConstellationLayout {
  type TreeNode = { id: number; ring: number; from: number | null; kind: EdgeKind | null; children: number[] };
  const tree = new Map<number, TreeNode>([[centerId, { id: centerId, ring: 0, from: null, kind: null, children: [] }]]);
  const queue = [centerId];

  while (queue.length > 0) {
    const current = tree.get(queue.shift()!)!;
    const neighbours: [number, EdgeKind][] = [
      ...parentsOf(index, current.id).map((id): [number, EdgeKind] => [id, "parent"]),
      ...partnersOf(index, current.id).map(({ id }): [number, EdgeKind] => [id, "partner"]),
      ...siblingsOf(index, current.id).map((id): [number, EdgeKind] => [id, "sibling"]),
      ...childrenOf(index, current.id).map((id): [number, EdgeKind] => [id, "child"]),
    ];
    for (const [id, kind] of neighbours) {
      if (tree.has(id)) continue;
      // Partneri ďalej od stredu stoja na tej istej dráhe vedľa svojho manžela/manželky.
      const ring = kind === "partner" && current.ring >= 2 ? current.ring : current.ring + 1;
      tree.set(id, { id, ring, from: current.id, kind, children: [] });
      current.children.push(id);
      queue.push(id);
    }
  }

  const weight = new Map<number, number>();
  const weigh = (id: number): number => {
    const node = tree.get(id)!;
    // Utlmené, aby hlboké vetvy predkov nevytlačili ľudí na vnútorných dráhach.
    const value = 1 + 0.25 * node.children.reduce((sum, child) => sum + weigh(child), 0);
    weight.set(id, value);
    return value;
  };
  weigh(centerId);

  const nodes = new Map<number, LayoutNode>();
  const place = (id: number, angle: number) => {
    const node = tree.get(id)!;
    const radius = ringRadius(node.ring);
    const layoutNode: LayoutNode = {
      id,
      ring: node.ring,
      angle: round(angle),
      x: radius === 0 ? 0 : round(Math.cos(toRad(angle)) * radius),
      y: radius === 0 ? 0 : round(Math.sin(toRad(angle)) * radius),
      from: node.from,
      kind: node.kind,
      direct: isDirectLine(node.from === null ? null : nodes.get(node.from)!, node.kind),
    };
    nodes.set(id, layoutNode);
    return layoutNode;
  };

  const assign = (id: number, start: number, end: number) => {
    const node = tree.get(id)!;
    const parent = nodes.get(id)!;
    if (node.children.length === 0) return;
    const father = index.byId.get(id)?.fatherId;
    const middle = (start + end) / 2;
    const counters = new Map<EdgeKind, number>();
    const counts = new Map<EdgeKind, number>();
    for (const childId of node.children) {
      const kind = tree.get(childId)!.kind!;
      counts.set(kind, (counts.get(kind) ?? 0) + 1);
    }
    // Poradie vo výseku podľa toho, kam by osoba prirodzene padla (otec vľavo, deti pod rodičom…).
    const ordered = node.children
      .map((childId) => {
        const kind = tree.get(childId)!.kind!;
        const order = counters.get(kind) ?? 0;
        counters.set(kind, order + 1);
        const offset = preferredOffset(kind, parent.x, order, counts.get(kind)!, childId === father);
        const angle = (Math.atan2(parent.y + offset.dy, parent.x + offset.dx) * 180) / Math.PI;
        return { childId, key: normalizeAround(angle, middle) };
      })
      .sort((left, right) => left.key - right.key);

    const total = ordered.reduce((sum, item) => sum + weight.get(item.childId)!, 0);
    const sideCount = { [-1]: 0, [1]: 0 } as Record<number, number>;
    let cursor = start;
    for (const { childId } of ordered) {
      const span = ((end - start) * weight.get(childId)!) / total;
      const slice = cursor + span / 2;
      if (tree.get(childId)!.kind === "partner") {
        // Tesne vedľa partnera na jeho dráhe, na strane svojho výseku.
        const side = slice >= parent.angle ? 1 : -1;
        sideCount[side] += 1;
        const step = (PARTNER_GAP / ringRadius(node.ring)) * (180 / Math.PI);
        place(childId, parent.angle + side * step * sideCount[side]);
      } else {
        place(childId, slice);
      }
      assign(childId, cursor, cursor + span);
      cursor += span;
    }
  };

  place(centerId, -90);
  const center = tree.get(centerId)!;
  const groupWeights = new Map<EdgeKind, number>();
  for (const childId of center.children) {
    const kind = tree.get(childId)!.kind!;
    // Podiel skupiny = koľko ľudí z nej je na druhej dráhe, aby boli rozložení rovnomerne.
    groupWeights.set(kind, (groupWeights.get(kind) ?? 0) + 1 + tree.get(childId)!.children.length);
  }
  const sectors = firstRingSectors(groupWeights);
  for (const kind of FIRST_RING_ORDER) {
    const ids = center.children.filter((childId) => tree.get(childId)!.kind === kind);
    if (ids.length === 0) continue;
    const [start, end] = sectors.get(kind)!;
    // Deti a súrodenci (spodok a ľavá strana) idú zľava doprava proti smeru uhla.
    const ordered = kind === "child" || kind === "sibling" ? [...ids].reverse() : ids;
    const [slotStart, slotEnd] = FIRST_RING_SLOTS[kind];
    const slot = (slotEnd - slotStart) / ordered.length;
    const total = ordered.reduce((sum, childId) => sum + weight.get(childId)!, 0);
    let cursor = start;
    ordered.forEach((childId, position) => {
      const span = ((end - start) * weight.get(childId)!) / total;
      place(childId, slotStart + slot * (position + 0.5));
      // Medzera medzi vetvami, aby sa mená na ich okrajoch neprekrývali.
      const padding = Math.min(4, span / 6);
      assign(childId, cursor + padding, cursor + span - padding);
      cursor += span;
    });
  }

  spreadIntoBands([...nodes.values()]);

  const partnerLinks: [number, number][] = [];
  for (const [id, partners] of index.partners) {
    for (const { id: other } of partners) {
      if (other < id || !nodes.has(id) || !nodes.has(other)) continue;
      if (tree.get(id)!.from === other || tree.get(other)!.from === id) continue;
      partnerLinks.push([id, other]);
    }
  }

  const list = [...nodes.values()].sort((left, right) => left.ring - right.ring || left.angle - right.angle);
  const maxAncestorRing = list.reduce((max, node) => (node.direct && node.kind === "parent" ? Math.max(max, node.ring) : max), 0);

  return {
    nodes: list,
    byId: nodes,
    maxRing: list.reduce((max, node) => Math.max(max, node.ring), 0),
    maxAncestorRing,
    partnerLinks,
  };
}

/** Cesta po stromovej štruktúre rozloženia zo stredu k osobe (pre zlatú čiaru). */
export function pathFromCenter(layout: ConstellationLayout, id: number): number[] {
  const path: number[] = [];
  for (let node = layout.byId.get(id); node; node = node.from === null ? undefined : layout.byId.get(node.from)) {
    path.unshift(node.id);
  }
  return path;
}

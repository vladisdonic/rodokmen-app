import { childrenOf, parentsOf, partnersOf, siblingsOf, type FamilyIndex } from "./family";
import { yearOf } from "./dates";

/**
 * Klasický rodokmeň po generáciách okolo osoby v strede: predkovia hore (každý pár nad svojím
 * dieťaťom), potomkovia dole (deti visia z rámčeka rodičov). Manželia sú v spoločnom rámčeku.
 * Výsledok sú obdĺžniky a čiary v pixeloch, vykreslenie rieši komponent.
 */

export type TreeCard = { id: number; x: number; y: number; w: number; h: number; row: number };
export type TreeFrame = {
  x: number;
  y: number;
  w: number;
  h: number;
  row: number;
  highlight: boolean;
  /** Rok sobáša na hornom okraji („∞ 1965“), ak je to manželstvo so známym rokom. */
  weddingYear: number | null;
};
export type TreeLink = { d: string; kind: "parent" | "sibling"; gold: boolean };
export type TreeChip = { x: number; y: number; w: number; h: number; count: number };

export type TreeLayout = {
  cards: TreeCard[];
  frames: TreeFrame[];
  links: TreeLink[];
  chip: TreeChip | null;
  rows: { row: number; y: number }[];
  width: number;
  height: number;
};

export type TreeOptions = {
  ancestors: number;
  descendants: number;
  siblings: boolean;
  partners: boolean;
  /** Jednotná šírka všetkých kariet (podľa najdlhšieho textu v strome), inak predvolená. */
  cardWidth?: number;
};

/**
 * Karta: avatar vľavo, vpravo štyri riadky – krstné meno, priezvisko, vzťah, roky.
 * Šírka je pre všetky karty rovnaká, aby rady pôsobili pokojne; výška je pevná.
 */
const PAD_X = 12;
const AVATAR = 40;
const TEXT_GAP = 10;

/** Všetky rozmery v px – karta ich používa priamo, nie cez rem, aby meranie sedelo pri každom písme. */
export const TREE_CARD = {
  h: 88,
  padX: PAD_X,
  avatar: AVATAR,
  textGap: TEXT_GAP,
  /** Vodorovné odsadenie + avatar + medzera pred textom. */
  chrome: PAD_X * 2 + AVATAR + TEXT_GAP,
  minW: 176,
  maxW: 264,
  defaultW: 200,
} as const;

/** Šírka karty pre najširší riadok textu v strome, v rozumných hraniciach. */
export function cardWidthFor(textWidths: Iterable<number>) {
  const widest = Math.max(0, ...textWidths);
  const width = Math.ceil(widest + TREE_CARD.chrome + 2);
  return Math.min(TREE_CARD.maxW, Math.max(TREE_CARD.minW, width));
}

const PAD = 6;
const INNER_GAP = 12;
const GAP = 16;
/** Výška rámčeka je 100 px, zvyšok radu je miesto na čiary a odznak sobáša. */
const ROW_H = 152;
const MARGIN = 24;
/** Vľavo miesto na názvy generácií. */
const LABEL_SPACE = 120;
const CHIP = { w: 136, h: 36 };

type Size = { w: number; h: number };
const frameWidth = (size: Size, members: number) => (members === 0 ? 0 : PAD * 2 + members * size.w + (members - 1) * INNER_GAP);
const frameHeight = (size: Size) => size.h + PAD * 2;

type Placed = { cards: TreeCard[]; frames: TreeFrame[]; links: TreeLink[] };
type Block = { w: number; place: (x0: number, out: Placed) => { anchors: Map<number, { x: number; top: number; bottom: number }> } };

function weddingYear(index: FamilyIndex, a: number, b: number) {
  const partnership = partnersOf(index, a).find((partner) => partner.id === b)?.partnership;
  return partnership?.kind === "marriage" ? yearOf(partnership.weddingText) : null;
}

/** Rámček s osobami vedľa seba; vráti stred hornej a dolnej hrany pre každú kartu. */
function placeFrame(index: FamilyIndex, size: Size, members: number[], row: number, x: number, y: number, out: Placed, highlight = false) {
  const w = frameWidth(size, members.length);
  const h = frameHeight(size);
  out.frames.push({
    x,
    y,
    w,
    h,
    row,
    highlight,
    weddingYear: members.length >= 2 ? weddingYear(index, members[0], members[1]) : null,
  });
  const anchors = new Map<number, { x: number; top: number; bottom: number }>();
  members.forEach((id, position) => {
    const cardX = x + PAD + position * (size.w + INNER_GAP);
    out.cards.push({ id, x: cardX, y: y + PAD, w: size.w, h: size.h, row });
    anchors.set(id, { x: cardX + size.w / 2, top: y, bottom: y + h });
  });
  return { w, h, anchors, center: x + w / 2 };
}

const elbow = (fromX: number, fromY: number, toX: number, toY: number) => {
  const middle = Math.round((fromY + toY) / 2);
  return `M${fromX} ${fromY}V${middle}H${toX}V${toY}`;
};

export function layoutTree(index: FamilyIndex, centerId: number, options: TreeOptions): TreeLayout {
  const CARD: Size = { w: options.cardWidth ?? TREE_CARD.defaultW, h: TREE_CARD.h };
  const rowY = (row: number) => row * ROW_H;
  const out: Placed = { cards: [], frames: [], links: [] };

  /** Rodičia osoby ako pár a nad nimi ich predkovia. */
  const ancestors = (personId: number, childRow: number, remaining: number): (Block & { parents: number[] }) | null => {
    const parents = parentsOf(index, personId);
    if (remaining <= 0 || parents.length === 0) return null;
    const row = childRow - 1;
    const upper = parents.map((parentId) => ancestors(parentId, row, remaining - 1));
    const upperWidth = upper.reduce((sum, block) => sum + (block?.w ?? 0), 0) + (upper.filter(Boolean).length > 1 ? GAP : 0);
    const own = frameWidth(CARD, parents.length);
    const w = Math.max(own, upperWidth);
    return {
      w,
      parents,
      place: (x0, target) => {
        const frame = placeFrame(index, CARD, parents, row, x0 + (w - own) / 2, rowY(row), target);
        let cursor = x0 + (w - upperWidth) / 2;
        parents.forEach((parentId, position) => {
          const block = upper[position];
          if (!block) return;
          const placed = block.place(cursor, target);
          cursor += block.w + GAP;
          const top = frame.anchors.get(parentId)!;
          const above = [...placed.anchors.values()];
          const fromX = Math.round(above.reduce((sum, anchor) => sum + anchor.x, 0) / above.length);
          target.links.push({ d: elbow(fromX, above[0].bottom, top.x, top.top), kind: "parent", gold: false });
        });
        return { anchors: frame.anchors };
      },
    };
  };

  /** Osoba s partnermi v rámčeku a pod ňou deti. */
  const descendants = (personId: number, row: number, remaining: number): Block => {
    const members = [personId, ...(options.partners ? partnersOf(index, personId).map((partner) => partner.id) : [])];
    const kids = remaining > 0 ? childrenOf(index, personId) : [];
    const kidBlocks = kids.map((kidId) => descendants(kidId, row + 1, remaining - 1));
    const kidsWidth = kidBlocks.reduce((sum, block) => sum + block.w, 0) + Math.max(0, kidBlocks.length - 1) * GAP;
    const own = frameWidth(CARD, members.length);
    const w = Math.max(own, kidsWidth);
    return {
      w,
      place: (x0, target) => {
        const frame = placeFrame(index, CARD, members, row, x0 + (w - own) / 2, rowY(row), target, row === 0);
        let cursor = x0 + (w - kidsWidth) / 2;
        for (const [position, block] of kidBlocks.entries()) {
          const placed = block.place(cursor, target);
          cursor += block.w + GAP;
          const kid = placed.anchors.get(kids[position])!;
          target.links.push({ d: elbow(frame.center, frame.anchors.get(personId)!.bottom, kid.x, kid.top), kind: "parent", gold: false });
        }
        return { anchors: frame.anchors };
      },
    };
  };

  // Stredný rad: súrodenci (alebo čip „+N súrodenci“) vľavo, stred s partnermi.
  const center = descendants(centerId, 0, options.descendants);
  const siblings = siblingsOf(index, centerId);
  const siblingWidth = options.siblings
    ? siblings.length * (CARD.w + GAP)
    : siblings.length > 0
      ? CHIP.w + GAP
      : 0;

  const centerAncestors = ancestors(centerId, 0, options.ancestors);
  const partnerId = options.partners ? partnersOf(index, centerId)[0]?.id : undefined;
  const partnerAncestors = partnerId !== undefined ? ancestors(partnerId, 0, Math.min(1, options.ancestors)) : null;

  // Najprv v lokálnych súradniciach so stredom rámčeka na x = 0, potom posunieme.
  const centerFrameOwn = frameWidth(CARD, 1 + (partnerId !== undefined ? partnersOf(index, centerId).length : 0));
  const centerX0 = -center.w / 2;
  const centerFrameX = centerX0 + (center.w - centerFrameOwn) / 2;
  const centerCardX = centerFrameX + PAD + CARD.w / 2;
  const partnerCardX = centerCardX + CARD.w + INNER_GAP;

  const placed = center.place(centerX0, out);
  const centerAnchor = placed.anchors.get(centerId)!;

  let parentsFrameCenter: number | null = null;
  let parentsBottom = 0;
  if (centerAncestors) {
    const x0 = centerCardX - centerAncestors.w / 2;
    const result = centerAncestors.place(x0, out);
    const anchors = [...result.anchors.values()];
    parentsFrameCenter = Math.round(anchors.reduce((sum, anchor) => sum + anchor.x, 0) / anchors.length);
    parentsBottom = anchors[0].bottom;
    out.links.push({ d: elbow(parentsFrameCenter, parentsBottom, centerAnchor.x, centerAnchor.top), kind: "parent", gold: true });
    if (partnerAncestors && partnerId !== undefined) {
      // Rodičia partnera sú len v rade rodičov, stačí sa vyhnúť rámčekom v tom rade.
      const desired = partnerCardX - partnerAncestors.w / 2;
      const rightInRow = Math.max(...out.frames.filter((frame) => frame.row === -1).map((frame) => frame.x + frame.w));
      const px0 = Math.max(desired, rightInRow + GAP);
      const partnerResult = partnerAncestors.place(px0, out);
      const partnerAnchors = [...partnerResult.anchors.values()];
      const from = Math.round(partnerAnchors.reduce((sum, anchor) => sum + anchor.x, 0) / partnerAnchors.length);
      out.links.push({ d: elbow(from, partnerAnchors[0].bottom, placed.anchors.get(partnerId)!.x, centerAnchor.top), kind: "parent", gold: false });
    }
  } else if (partnerAncestors && partnerId !== undefined) {
    const partnerResult = partnerAncestors.place(partnerCardX - partnerAncestors.w / 2, out);
    const partnerAnchors = [...partnerResult.anchors.values()];
    const from = Math.round(partnerAnchors.reduce((sum, anchor) => sum + anchor.x, 0) / partnerAnchors.length);
    out.links.push({ d: elbow(from, partnerAnchors[0].bottom, placed.anchors.get(partnerId)!.x, centerAnchor.top), kind: "parent", gold: false });
  }

  // Súrodenci naľavo od stredového rámčeka, so spoločnými rodičmi.
  let chip: TreeChip | null = null;
  const leftEdge = Math.min(centerFrameX, ...out.frames.filter((frame) => frame.row === 0).map((frame) => frame.x));
  if (siblings.length > 0) {
    const y = rowY(0);
    if (options.siblings) {
      siblings.forEach((siblingId, position) => {
        const x = leftEdge - siblingWidth + position * (CARD.w + GAP);
        out.cards.push({ id: siblingId, x, y: y + PAD, w: CARD.w, h: CARD.h, row: 0 });
        if (parentsFrameCenter !== null) {
          out.links.push({ d: elbow(parentsFrameCenter, parentsBottom, x + CARD.w / 2, y + PAD), kind: "parent", gold: false });
        }
      });
    } else {
      chip = { x: leftEdge - siblingWidth, y: y + (frameHeight(CARD) - CHIP.h) / 2, ...CHIP, count: siblings.length };
      if (parentsFrameCenter !== null) {
        out.links.push({ d: elbow(parentsFrameCenter, parentsBottom, chip.x + chip.w / 2, chip.y), kind: "sibling", gold: false });
      }
    }
  }

  // Posun do kladných súradníc s okrajom.
  const minX = Math.min(...out.frames.map((frame) => frame.x), ...out.cards.map((card) => card.x), chip?.x ?? Infinity) - LABEL_SPACE;
  const maxX = Math.max(...out.frames.map((frame) => frame.x + frame.w), ...out.cards.map((card) => card.x + card.w)) + MARGIN;
  const minY = Math.min(...out.frames.map((frame) => frame.y)) - MARGIN / 2;
  const sx = (value: number) => Math.round(value - minX);
  const sy = (value: number) => Math.round(value - minY);
  const shiftPath = (d: string) =>
    d.replace(/M(-?[\d.]+) (-?[\d.]+)V(-?[\d.]+)H(-?[\d.]+)V(-?[\d.]+)/, (_, x1, y1, v1, h, v2) => `M${sx(+x1)} ${sy(+y1)}V${sy(+v1)}H${sx(+h)}V${sy(+v2)}`);

  const rows = [...new Set(out.frames.map((frame) => frame.row))].sort((left, right) => left - right);
  const maxY = Math.max(...out.frames.map((frame) => frame.y + frame.h));

  return {
    cards: out.cards.map((card) => ({ ...card, x: sx(card.x), y: sy(card.y) })),
    frames: out.frames.map((frame) => ({ ...frame, x: sx(frame.x), y: sy(frame.y) })),
    links: out.links.map((link) => ({ ...link, d: shiftPath(link.d) })),
    chip: chip ? { ...chip, x: sx(chip.x), y: sy(chip.y) } : null,
    rows: rows.map((row) => ({ row, y: sy(rowY(row)) })),
    width: Math.round(maxX - minX),
    height: sy(maxY) + MARGIN,
  };
}

export function generationLabel(row: number, centerFirstName: string) {
  if (row === 0) return `Generácia · ${centerFirstName}`;
  const up = ["Rodičia", "Starí rodičia", "Prarodičia"];
  const down = ["Deti", "Vnúčatá", "Pravnúčatá"];
  if (row < 0) return up[-row - 1] ?? `${"pra".repeat(-row - 2)}rodičia`.replace(/^p/, "P");
  return down[row - 1] ?? `${"Pra".concat("pra".repeat(row - 3))}vnúčatá`;
}

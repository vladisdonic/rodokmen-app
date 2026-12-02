import { z } from "zod";

/** Rámček na fotke ako podiel šírky a výšky obrázka (0–1), aby sedel pri každej veľkosti zobrazenia. */
export type Box = { x: number; y: number; w: number; h: number };
export type Point = { x: number; y: number };

/** Osoba z rodokmeňa (legacy_id) alebo niekto mimo neho s poznámkou; `box` null = bez polohy. */
export type PhotoTag =
  | { kind: "person"; key: string; personId: number; box: Box | null }
  | { kind: "guest"; key: string; guestId: string; label: string; box: Box | null };

/** Najmenší rámček (podiel strany) – menší je skôr omyl než tvár. */
export const MIN_BOX = 0.01;

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const round4 = (value: number) => Math.round(value * 10000) / 10000;

/** Rámček medzi začiatkom a koncom ťahania (v ľubovoľnom smere), orezaný na fotku. */
export function boxFromDrag(start: Point, end: Point): Box {
  const x1 = clamp01(Math.min(start.x, end.x));
  const y1 = clamp01(Math.min(start.y, end.y));
  const x2 = clamp01(Math.max(start.x, end.x));
  const y2 = clamp01(Math.max(start.y, end.y));
  return { x: round4(x1), y: round4(y1), w: round4(x2 - x1), h: round4(y2 - y1) };
}

/**
 * Rámček predvolenej veľkosti okolo bodu (ťuknutie bez ťahania). Na fotke je štvorcový:
 * `size` je podiel kratšej strany, `aspect` = šírka / výška obrázka.
 */
export function boxAround(point: Point, aspect: number, size = 0.14): Box {
  const w = aspect >= 1 ? size / aspect : size;
  const h = aspect >= 1 ? size : size * aspect;
  const x = Math.min(1 - w, Math.max(0, point.x - w / 2));
  const y = Math.min(1 - h, Math.max(0, point.y - h / 2));
  return { x, y, w, h };
}

export type Rect = { left: number; top: number; width: number; height: number };

/** Kde v kontajneri leží obrázok s `object-fit: contain` (vycentrovaný). */
export function containRect(container: { width: number; height: number }, natural: { width: number; height: number }): Rect | null {
  if (!natural.width || !natural.height || !container.width || !container.height) return null;
  const scale = Math.min(container.width / natural.width, container.height / natural.height);
  const width = natural.width * scale;
  const height = natural.height * scale;
  return { left: (container.width - width) / 2, top: (container.height - height) / 2, width, height };
}

/** Rámček od klienta: konečné čísla, zaokrúhlené, orezané na fotku a nie menšie než MIN_BOX. */
export const boxSchema = z
  .object({ x: z.number(), y: z.number(), w: z.number(), h: z.number() })
  .transform((box, context) => {
    const x = round4(box.x);
    const y = round4(box.y);
    const valid = [box.x, box.y, box.w, box.h].every(Number.isFinite) && x >= 0 && y >= 0 && x <= 1 - MIN_BOX && y <= 1 - MIN_BOX;
    const w = round4(Math.min(box.w, 1 - x));
    const h = round4(Math.min(box.h, 1 - y));
    if (!valid || !(w >= MIN_BOX) || !(h >= MIN_BOX)) {
      context.addIssue({ code: "custom", message: "Rámček nie je na fotke." });
      return z.NEVER;
    }
    return { x, y, w, h };
  });

/** Poznámka k osobe mimo rodokmeňa („suseda z Brezna“). */
export const GUEST_LABEL_MAX = 120;

export const guestLabelSchema = z
  .string()
  .trim()
  .min(1, "Napíšte, kto to je.")
  .max(GUEST_LABEL_MAX, `Poznámka môže mať najviac ${GUEST_LABEL_MAX} znakov.`);

/** Poradie na čítanie a klávesnicu: zľava doprava, označenia bez polohy na koniec. */
export function readingOrder<T extends { box: Box | null }>(tags: T[]): T[] {
  const center = (box: Box) => box.x + box.w / 2;
  return [...tags].sort((left, right) => {
    if (!left.box || !right.box) return left.box ? -1 : right.box ? 1 : 0;
    return center(left.box) - center(right.box) || left.box.y - right.box.y;
  });
}

/** Miesto (podiel výšky fotky), ktoré tooltip s menom potrebuje pod alebo nad tvárou. */
const TOOLTIP_ROOM = 0.18;

/**
 * Meno sa ukáže pod tvárou; keď je tvár pri spodnom okraji, nad ňou. Pri veľkej tvári (portrét
 * na celú fotku) nie je miesto ani tam – vtedy ide dovnútra rámčeka k jeho spodnému okraju.
 */
export function tooltipSide(box: Box): "above" | "below" | "inside" {
  if (1 - (box.y + box.h) >= TOOLTIP_ROOM) return "below";
  return box.y >= TOOLTIP_ROOM ? "above" : "inside";
}

const NUDGE = 0.02;

/** Klávesnica v editore: šípky posúvajú rámček, so Shiftom menia jeho šírku/výšku (v rámci fotky). */
export function nudgeBox(box: Box, key: string, resize: boolean): Box {
  const dx = key === "ArrowRight" ? NUDGE : key === "ArrowLeft" ? -NUDGE : 0;
  const dy = key === "ArrowDown" ? NUDGE : key === "ArrowUp" ? -NUDGE : 0;
  if (dx === 0 && dy === 0) return box;
  if (resize) {
    const w = Math.min(1 - box.x, Math.max(MIN_BOX * 2, box.w + dx));
    const h = Math.min(1 - box.y, Math.max(MIN_BOX * 2, box.h + dy));
    return { ...box, w: round4(w), h: round4(h) };
  }
  return { ...box, x: round4(Math.min(1 - box.w, Math.max(0, box.x + dx))), y: round4(Math.min(1 - box.h, Math.max(0, box.y + dy))) };
}

/** Tooltip pri ľavom/pravom okraji fotky zarovnaný k rámčeku, aby nepretiekol mimo fotky. */
export function tooltipAlign(box: Box): "start" | "center" | "end" {
  const center = box.x + box.w / 2;
  return center < 0.2 ? "start" : center > 0.8 ? "end" : "center";
}

/** Prekrytie dvoch rámčekov (intersection over union), 0–1. */
export function iou(a: Box, b: Box) {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  if (w <= 0 || h <= 0) return 0;
  const intersection = w * h;
  return intersection / (a.w * a.h + b.w * b.h - intersection);
}

/**
 * Výrezy fotky pre detekciu tvárí: celá fotka a mriežky n×n s presahom. Model vidí obraz zmenšený
 * na malý štvorec, takže malé tváre na skupinovej fotke nájde až vo výreze.
 */
export function detectionTiles(grids: number[], overlap: number): Box[] {
  return grids.flatMap((n) => {
    if (n === 1) return [{ x: 0, y: 0, w: 1, h: 1 }];
    const size = Math.min(1, (1 + overlap * (n - 1)) / n);
    const step = (1 - size) / (n - 1);
    return Array.from({ length: n * n }, (_, index) => ({ x: (index % n) * step, y: Math.floor(index / n) * step, w: size, h: size }));
  });
}

const containsCenter = (outer: Box, inner: Box) => {
  const x = inner.x + inner.w / 2;
  const y = inner.y + inner.h / 2;
  return x > outer.x && x < outer.x + outer.w && y > outer.y && y < outer.y + outer.h;
};

/**
 * Nálezy z viacerých výrezov zlúčené do tvárí. Prekrývajúce sa (IoU > 0,3) sú jedna tvár s rámčekom
 * najistejšieho nálezu. Na starých fotkách má model nízke skóre, preto tvár berieme, keď je istá
 * (≥ `sure`), alebo ju našiel aspoň v dvoch výrezoch (≥ `likely`) – osamotené slabé nálezy sú
 * zvyčajne vzor látky či kytica. Rámček cez stred inej tváre je skupina, nie tvár.
 */
export function mergeFaces(
  found: { box: Box; score: number }[],
  { minScore = 0.4, likely = 0.5, sure = 0.6 } = {},
): Box[] {
  const clusters: { box: Box; score: number; hits: number }[] = [];
  for (const { box, score } of [...found].filter((item) => item.score >= minScore).sort((left, right) => right.score - left.score)) {
    const cluster = clusters.find((other) => iou(other.box, box) > 0.3);
    if (cluster) cluster.hits += 1;
    else clusters.push({ box, score, hits: 1 });
  }
  const kept: Box[] = [];
  for (const { box, score, hits } of clusters) {
    if (score < sure && !(hits >= 2 && score >= likely)) continue;
    if (kept.some((face) => containsCenter(box, face) || containsCenter(face, box))) continue;
    kept.push(box);
  }
  return readingOrder(kept.map((box) => ({ box }))).map((item) => item.box);
}

/** Rámček tváre z detektora je tesný – zväčší ho o `factor` (podiel), aby zachytil aj vlasy a bradu. */
export function padBox(box: Box, factor: number): Box {
  const x = Math.max(0, box.x - (box.w * factor) / 2);
  const y = Math.max(0, box.y - (box.h * factor) / 2);
  return {
    x,
    y,
    w: Math.min(1, box.x + box.w * (1 + factor / 2)) - x,
    h: Math.min(1, box.y + box.h * (1 + factor / 2)) - y,
  };
}

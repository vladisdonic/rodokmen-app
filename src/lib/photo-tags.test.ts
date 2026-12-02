import { describe, expect, it } from "vitest";
import {
  boxAround,
  boxFromDrag,
  boxSchema,
  containRect,
  detectionTiles,
  guestLabelSchema,
  iou,
  mergeFaces,
  nudgeBox,
  padBox,
  readingOrder,
  tooltipAlign,
  tooltipSide,
  type PhotoTag,
} from "./photo-tags";

describe("boxFromDrag", () => {
  it("vytvorí rámček pri ťahaní ľubovoľným smerom", () => {
    expect(boxFromDrag({ x: 0.6, y: 0.5 }, { x: 0.2, y: 0.1 })).toEqual({ x: 0.2, y: 0.1, w: 0.4, h: 0.4 });
    expect(boxFromDrag({ x: 0.2, y: 0.5 }, { x: 0.6, y: 0.1 })).toEqual({ x: 0.2, y: 0.1, w: 0.4, h: 0.4 });
  });

  it("ťahanie mimo fotky oreže na jej okraj", () => {
    expect(boxFromDrag({ x: 0.8, y: 0.8 }, { x: 1.3, y: 1.2 })).toEqual({ x: 0.8, y: 0.8, w: 0.2, h: 0.2 });
    expect(boxFromDrag({ x: -0.2, y: 0.3 }, { x: 0.1, y: -1 })).toEqual({ x: 0, y: 0, w: 0.1, h: 0.3 });
  });
});

describe("boxAround", () => {
  it("na šírku: štvorec v pixeloch, výška = veľkosť", () => {
    const box = boxAround({ x: 0.5, y: 0.5 }, 2, 0.2);
    expect(box.h).toBeCloseTo(0.2);
    expect(box.w).toBeCloseTo(0.1);
    expect(box.x).toBeCloseTo(0.45);
    expect(box.y).toBeCloseTo(0.4);
  });

  it("na výšku: šírka = veľkosť", () => {
    const box = boxAround({ x: 0.5, y: 0.5 }, 0.5, 0.2);
    expect(box.w).toBeCloseTo(0.2);
    expect(box.h).toBeCloseTo(0.1);
  });

  it("pri okraji sa posunie dovnútra fotky", () => {
    const box = boxAround({ x: 0.99, y: 0.01 }, 1, 0.2);
    expect(box.x).toBeCloseTo(0.8);
    expect(box.y).toBeCloseTo(0);
    expect(box.x + box.w).toBeCloseTo(1);
  });
});

describe("containRect", () => {
  it("širšia fotka v kontajneri: pruhy hore a dole", () => {
    expect(containRect({ width: 400, height: 400 }, { width: 2000, height: 1000 })).toEqual({ left: 0, top: 100, width: 400, height: 200 });
  });

  it("vyššia fotka: pruhy po bokoch", () => {
    expect(containRect({ width: 400, height: 200 }, { width: 500, height: 1000 })).toEqual({ left: 150, top: 0, width: 100, height: 200 });
  });

  it("bez rozmerov fotky vráti null", () => {
    expect(containRect({ width: 400, height: 200 }, { width: 0, height: 0 })).toBeNull();
  });
});

describe("boxSchema", () => {
  it("zaokrúhli na 4 desatinné miesta a oreže na fotku", () => {
    expect(boxSchema.parse({ x: 0.123456, y: 0.5, w: 0.9, h: 0.25 })).toEqual({ x: 0.1235, y: 0.5, w: 0.8765, h: 0.25 });
  });

  it("odmietne rámček mimo fotky, záporný alebo príliš malý", () => {
    expect(boxSchema.safeParse({ x: 1.2, y: 0, w: 0.1, h: 0.1 }).success).toBe(false);
    expect(boxSchema.safeParse({ x: 0.1, y: 0.1, w: -0.1, h: 0.1 }).success).toBe(false);
    expect(boxSchema.safeParse({ x: 0.1, y: 0.1, w: 0.005, h: 0.1 }).success).toBe(false);
    expect(boxSchema.safeParse({ x: Number.NaN, y: 0.1, w: 0.1, h: 0.1 }).success).toBe(false);
  });
});

describe("guestLabelSchema", () => {
  it("oreže medzery a vyžaduje text", () => {
    expect(guestLabelSchema.parse("  suseda z Brezna ")).toBe("suseda z Brezna");
    expect(guestLabelSchema.safeParse("   ").success).toBe(false);
    expect(guestLabelSchema.safeParse("x".repeat(121)).success).toBe(false);
  });
});

describe("readingOrder", () => {
  const tag = (key: string, box: PhotoTag["box"]): PhotoTag => ({ kind: "guest", key, guestId: key, label: key, box });

  it("tváre zľava doprava, označenia bez polohy na koniec", () => {
    const tags = [
      tag("bez", null),
      tag("vpravo", { x: 0.7, y: 0.2, w: 0.1, h: 0.1 }),
      tag("vlavo", { x: 0.1, y: 0.6, w: 0.1, h: 0.1 }),
      tag("stred", { x: 0.4, y: 0.1, w: 0.1, h: 0.1 }),
    ];
    expect(readingOrder(tags).map((item) => item.key)).toEqual(["vlavo", "stred", "vpravo", "bez"]);
  });
});

describe("tooltipSide", () => {
  it("meno pod tvárou, pri spodnom okraji nad ňou", () => {
    expect(tooltipSide({ x: 0.1, y: 0.2, w: 0.1, h: 0.1 })).toBe("below");
    expect(tooltipSide({ x: 0.1, y: 0.75, w: 0.1, h: 0.15 })).toBe("above");
  });
});

describe("tooltipAlign", () => {
  it("pri okrajoch fotky zarovná k rámčeku, inak na stred", () => {
    expect(tooltipAlign({ x: 0.02, y: 0.2, w: 0.1, h: 0.1 })).toBe("start");
    expect(tooltipAlign({ x: 0.45, y: 0.2, w: 0.1, h: 0.1 })).toBe("center");
    expect(tooltipAlign({ x: 0.88, y: 0.2, w: 0.1, h: 0.1 })).toBe("end");
  });
});

describe("iou", () => {
  it("rovnaké rámčeky 1, oddelené 0, polovičný presah 1/3", () => {
    const box = { x: 0.1, y: 0.1, w: 0.2, h: 0.2 };
    expect(iou(box, box)).toBeCloseTo(1);
    expect(iou(box, { x: 0.5, y: 0.5, w: 0.2, h: 0.2 })).toBe(0);
    expect(iou(box, { x: 0.2, y: 0.1, w: 0.2, h: 0.2 })).toBeCloseTo(1 / 3);
  });
});

describe("detectionTiles", () => {
  it("celá fotka a mriežky 2×2 a 3×3 s presahom, všetko vnútri fotky", () => {
    const tiles = detectionTiles([1, 2, 3], 0.2);
    expect(tiles).toHaveLength(1 + 4 + 9);
    expect(tiles[0]).toEqual({ x: 0, y: 0, w: 1, h: 1 });
    for (const tile of tiles) {
      expect(tile.x).toBeGreaterThanOrEqual(0);
      expect(tile.x + tile.w).toBeLessThanOrEqual(1 + 1e-9);
      expect(tile.y + tile.h).toBeLessThanOrEqual(1 + 1e-9);
    }
    // susedné dlaždice 2×2 sa prekrývajú
    expect(tiles[1].x + tiles[1].w).toBeGreaterThan(tiles[2].x);
  });
});

describe("mergeFaces", () => {
  it("z prekrývajúcich sa nálezov nechá ten s vyšším skóre", () => {
    const merged = mergeFaces([
      { box: { x: 0.1, y: 0.1, w: 0.1, h: 0.1 }, score: 0.6 },
      { box: { x: 0.105, y: 0.1, w: 0.1, h: 0.1 }, score: 0.9 },
      { box: { x: 0.6, y: 0.6, w: 0.1, h: 0.1 }, score: 0.7 },
    ]);
    expect(merged).toEqual([
      { x: 0.105, y: 0.1, w: 0.1, h: 0.1 },
      { x: 0.6, y: 0.6, w: 0.1, h: 0.1 },
    ]);
  });

  it("slabý nález berie len vtedy, keď sa zopakoval v inom výreze", () => {
    const lonely = { box: { x: 0.7, y: 0.5, w: 0.15, h: 0.2 }, score: 0.5 };
    const twice = [
      { box: { x: 0.2, y: 0.2, w: 0.1, h: 0.1 }, score: 0.5 },
      { box: { x: 0.21, y: 0.2, w: 0.1, h: 0.1 }, score: 0.42 },
    ];
    const tooWeak = [
      { box: { x: 0.4, y: 0.6, w: 0.1, h: 0.1 }, score: 0.35 },
      { box: { x: 0.4, y: 0.6, w: 0.1, h: 0.1 }, score: 0.35 },
    ];
    expect(mergeFaces([lonely, ...twice, ...tooWeak])).toEqual([{ x: 0.2, y: 0.2, w: 0.1, h: 0.1 }]);
  });

  it("veľký rámček cez stred inej tváre zahodí", () => {
    const face = { box: { x: 0.62, y: 0.1, w: 0.07, h: 0.09 }, score: 0.82 };
    const group = { box: { x: 0.6, y: 0.08, w: 0.24, h: 0.3 }, score: 0.65 };
    expect(mergeFaces([face, group])).toEqual([face.box]);
  });
});

describe("padBox", () => {
  it("zväčší rámček okolo stredu a oreže ho na fotku", () => {
    const padded = padBox({ x: 0.4, y: 0.4, w: 0.2, h: 0.2 }, 0.5);
    expect(padded.x).toBeCloseTo(0.35);
    expect(padded.w).toBeCloseTo(0.3);
    const edge = padBox({ x: 0, y: 0.9, w: 0.1, h: 0.1 }, 0.5);
    expect(edge.x).toBe(0);
    expect(edge.y + edge.h).toBeCloseTo(1);
  });
});

describe("tooltipSide pri veľkej tvári", () => {
  it("keď nie je miesto ani pod, ani nad tvárou, meno ide dovnútra rámčeka", () => {
    expect(tooltipSide({ x: 0.1, y: 0.1, w: 0.6, h: 0.85 })).toBe("inside");
    expect(tooltipSide({ x: 0.1, y: 0.3, w: 0.6, h: 0.65 })).toBe("above");
  });
});

describe("nudgeBox", () => {
  const box = { x: 0.4, y: 0.4, w: 0.2, h: 0.2 };

  it("šípky posúvajú, Shift + šípky menia veľkosť", () => {
    expect(nudgeBox(box, "ArrowRight", false)).toEqual({ x: 0.42, y: 0.4, w: 0.2, h: 0.2 });
    expect(nudgeBox(box, "ArrowUp", false)).toEqual({ x: 0.4, y: 0.38, w: 0.2, h: 0.2 });
    expect(nudgeBox(box, "ArrowRight", true)).toEqual({ x: 0.4, y: 0.4, w: 0.22, h: 0.2 });
    expect(nudgeBox(box, "ArrowUp", true)).toEqual({ x: 0.4, y: 0.4, w: 0.2, h: 0.18 });
  });

  it("neprejde za okraj fotky ani pod najmenšiu veľkosť; iná klávesa nič nerobí", () => {
    expect(nudgeBox({ x: 0.79, y: 0, w: 0.2, h: 0.2 }, "ArrowRight", false).x).toBeCloseTo(0.8);
    expect(nudgeBox({ x: 0, y: 0, w: 0.2, h: 0.2 }, "ArrowLeft", false).x).toBe(0);
    expect(nudgeBox({ x: 0.8, y: 0, w: 0.2, h: 0.2 }, "ArrowRight", true).w).toBeCloseTo(0.2);
    expect(nudgeBox({ x: 0, y: 0, w: 0.02, h: 0.2 }, "ArrowLeft", true).w).toBeCloseTo(0.02);
    expect(nudgeBox(box, "Enter", false)).toBe(box);
  });
});

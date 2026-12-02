import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { indexFamily } from "./family";
import { cardWidthFor, generationLabel, layoutTree, TREE_CARD, type TreeLayout } from "./tree-layout";
import { CSV_PATH, loadFixture } from "@/test/osoby-fixture";

describe("tree-layout bez fixture", () => {
  it("šírka karty podľa najdlhšieho textu s minimom a maximom", () => {
    expect(cardWidthFor([])).toBe(TREE_CARD.minW);
    expect(cardWidthFor([40, 60])).toBe(TREE_CARD.minW);
    expect(cardWidthFor([150, 120])).toBe(150 + TREE_CARD.chrome + 2);
    expect(cardWidthFor([150.2])).toBe(Math.ceil(150.2 + TREE_CARD.chrome + 2));
    expect(cardWidthFor([900])).toBe(TREE_CARD.maxW);
  });

  it("názvy generácií", () => {
    expect(generationLabel(-2, "Marián")).toBe("Starí rodičia");
    expect(generationLabel(-4, "Marián")).toBe("Praprarodičia");
    expect(generationLabel(2, "Marián")).toBe("Vnúčatá");
    expect(generationLabel(4, "Marián")).toBe("Prapravnúčatá");
  });
});

// data/osoby.csv nie je v gite; skipIf telo describe aj tak spustí, preto návrat bez fixture.
const hasFixture = fs.existsSync(CSV_PATH);
describe.skipIf(!hasFixture)("layoutTree", () => {
  if (!hasFixture) return;
  const index = indexFamily(loadFixture().graph);
  const options = { ancestors: 3, descendants: 2, siblings: false, partners: true };
  const layout = layoutTree(index, 1, options);
  const card = (id: number) => layout.cards.find((item) => item.id === id)!;

  it("predkovia hore, potomkovia dole, manželia v jednom rámčeku", () => {
    expect(card(1).row).toBe(0);
    expect(card(59).row).toBe(0);
    expect(card(3).y).toBeLessThan(card(1).y);
    expect(card(5).y).toBeLessThan(card(3).y);
    expect(card(51).y).toBeLessThan(card(5).y);
    expect(card(60).y).toBeGreaterThan(card(1).y);
    expect(card(62).y).toBeGreaterThan(card(60).y);
    // Svokrovci nad manželkou, súrodenci zbalení do čipu.
    expect(card(103).row).toBe(-1);
    expect(layout.chip?.count).toBe(1);
    expect(layout.cards.some((item) => item.id === 2)).toBe(false);
    expect(layout.frames.filter((frame) => frame.highlight)).toHaveLength(1);
  });

  const expectNoOverlap = (tree: TreeLayout) => {
    for (const row of tree.rows) {
      const inRow = tree.cards.filter((item) => item.row === row.row).sort((left, right) => left.x - right.x);
      for (let i = 1; i < inRow.length; i++) expect(inRow[i].x).toBeGreaterThanOrEqual(inRow[i - 1].x + inRow[i - 1].w);
      const frames = tree.frames.filter((frame) => frame.row === row.row).sort((left, right) => left.x - right.x);
      for (let i = 1; i < frames.length; i++) expect(frames[i].x).toBeGreaterThanOrEqual(frames[i - 1].x + frames[i - 1].w);
    }
    // Rady nad sebou majú medzi rámčekmi miesto na čiary.
    const byRow = [...tree.rows].sort((left, right) => left.y - right.y);
    for (let i = 1; i < byRow.length; i++) {
      const upper = tree.frames.filter((frame) => frame.row === byRow[i - 1].row);
      const lower = tree.frames.filter((frame) => frame.row === byRow[i].row);
      expect(Math.min(...lower.map((frame) => frame.y))).toBeGreaterThanOrEqual(Math.max(...upper.map((frame) => frame.y + frame.h)) + 32);
    }
    expect(Math.min(...tree.cards.map((item) => item.x))).toBeGreaterThanOrEqual(0);
    expect(Math.max(...tree.cards.map((item) => item.x + item.w))).toBeLessThanOrEqual(tree.width);
    expect(Math.max(...tree.cards.map((item) => item.y + item.h))).toBeLessThanOrEqual(tree.height);
  };

  it("karty sa v rade neprekrývajú", () => {
    expectNoOverlap(layout);
  });

  it("jednotná šírka kariet aj pri najväčšom strome a širokých kartách", () => {
    for (const cardWidth of [TREE_CARD.minW, TREE_CARD.maxW]) {
      const big = layoutTree(index, 1, { ancestors: 6, descendants: 4, siblings: true, partners: true, cardWidth });
      expect(new Set(big.cards.map((item) => item.w))).toEqual(new Set([cardWidth]));
      expect(new Set(big.cards.map((item) => item.h))).toEqual(new Set([TREE_CARD.h]));
      expectNoOverlap(big);
    }
    const narrow = layoutTree(index, 1, { ...options, cardWidth: TREE_CARD.minW });
    const wide = layoutTree(index, 1, { ...options, cardWidth: TREE_CARD.maxW });
    expect(wide.width).toBeGreaterThan(narrow.width);
    expect(wide.cards.map((item) => item.id)).toEqual(narrow.cards.map((item) => item.id));
  });


  it("súrodenci ako karty a bez partnerov", () => {
    const open = layoutTree(index, 1, { ...options, siblings: true, partners: false });
    expect(open.cards.some((item) => item.id === 2)).toBe(true);
    expect(open.cards.some((item) => item.id === 59)).toBe(false);
    expect(open.chip).toBeNull();
  });
});

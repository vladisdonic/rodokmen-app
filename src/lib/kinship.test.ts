import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { indexFamily } from "./family";
import { kinshipDistances, kinshipPath, relationship, relationshipToViewer } from "./kinship";
import { CSV_PATH, loadFixture } from "@/test/osoby-fixture";

// data/osoby.csv nie je v gite; skipIf telo describe aj tak spustí, preto návrat bez fixture.
const hasFixture = fs.existsSync(CSV_PATH);
describe.skipIf(!hasFixture)("relationship podľa hárku Osoby", () => {
  if (!hasFixture) return;
  const { graph, expected } = loadFixture();
  const index = indexFamily(graph);

  it.each([...expected].map(([id, relation]) => [id, relation]))(
    "osoba %i je pre Romana „%s“",
    (id, relation) => {
      expect(relationship(1, id as number, index)).toBe(relation);
    },
  );

  it("vzťahy z pohľadu iných osôb (ukážky z návrhu výberu)", () => {
    const cases: [from: number, to: number, relation: string][] = [
      [4, 3, "manžel"],
      [4, 62, "pravnučka"],
      [59, 3, "svokor"],
      [59, 62, "vnučka"],
      [103, 3, "svat"],
      [103, 62, "pravnučka"],
      [2, 62, "praneter"],
      [60, 3, "starý otec"],
      [61, 3, "starý otec manželky"],
      [61, 62, "dcéra"],
      [64, 62, "neter"],
      [3, 72, "sestra"],
      [3, 70, "brat"],
      [60, 42, "prastrýko"],
    ];
    for (const [from, to, relation] of cases) expect(relationship(from, to, index), `${from} → ${to}`).toBe(relation);
  });

  it("privlastnenie pre panel", () => {
    expect(relationshipToViewer(1, 3, index)).toBe("váš otec");
    expect(relationshipToViewer(1, 59, index)).toBe("vaša manželka");
    expect(relationshipToViewer(1, 1, index)).toBe("vy");
    expect(relationshipToViewer(1, 117, index)).toBe("bez väzby");
  });

  it("cesta cez spoločného predka", () => {
    expect(kinshipPath(1, 74, index)).toEqual([1, 3, 5, 72, 74]);
    expect(kinshipPath(1, 1, index)).toEqual([1]);
  });

  it("vzdialenosti jedným prehľadaním súhlasia s dĺžkou cesty", () => {
    const distances = kinshipDistances(1, index);
    for (const id of [3, 74, 108, 62]) expect(distances.get(id)).toBe(kinshipPath(1, id, index)!.length - 1);
  });
});

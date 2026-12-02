import fs from "node:fs";
import { describe, expect, it } from "vitest";
import {
  BAND_WIDTH,
  layoutConstellation,
  minNeighbourArc,
  pathFromCenter,
  ringRadius,
  spreadAngles,
  type LayoutNode,
} from "./constellation-layout";
import { indexFamily, type Partnership, type Person } from "./family";
import { CSV_PATH, loadFixture } from "@/test/osoby-fixture";

const person = (id: number, fatherId: number | null = null): Person => ({
  id,
  title: null,
  givenName: `Osoba ${id}`,
  surname: "Test",
  birthSurname: null,
  gender: "M",
  birthText: null,
  birthPlace: null,
  deathText: null,
  deathPlace: null,
  occupation: null,
  fatherId,
  motherId: null,
  photoCount: 0,
  documentCount: 0,
  portraitId: null,
});

/** Odchýlka od kružnice dráhy ako podiel medzery medzi dráhami. */
const drift = (node: LayoutNode) => Math.abs(Math.hypot(node.x, node.y) - ringRadius(node.ring)) / (ringRadius(node.ring) - ringRadius(node.ring - 1));

/** Najmenší oblúk medzi susedmi na každej dráhe od 2. ďalej (na kružnici dráhy) ako podiel minimálneho rozostupu. */
function tightestNeighbours(nodes: LayoutNode[]) {
  const rings = new Map<number, LayoutNode[]>();
  for (const node of nodes) if (node.ring >= 2) rings.set(node.ring, [...(rings.get(node.ring) ?? []), node]);
  let tightest = Infinity;
  for (const [ring, ringNodes] of rings) {
    if (ringNodes.length < 2) continue;
    const angles = ringNodes.map((node) => node.angle).sort((left, right) => left - right);
    // Preplnená dráha sa rozloží rovnomerne, vtedy je to najviac, čo sa zmestí.
    const needed = Math.min(minNeighbourArc(ring), (2 * Math.PI * ringRadius(ring)) / ringNodes.length);
    angles.forEach((angle, position) => {
      const next = position === angles.length - 1 ? angles[0] + 360 : angles[position + 1];
      tightest = Math.min(tightest, (((next - angle) * Math.PI) / 180) * ringRadius(ring) / needed);
    });
  }
  return tightest;
}

/** Partneri na tej istej dráhe, medzi ktorými je iná hviezda tej dráhy (okrem ďalších partnerov). */
function separatedCouples(nodes: LayoutNode[]) {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  return nodes.filter((node) => {
    const spouse = node.kind === "partner" ? byId.get(node.from!)! : undefined;
    if (!spouse || spouse.ring !== node.ring || node.ring < 2) return false;
    const [low, high] = [Math.min(node.angle, spouse.angle), Math.max(node.angle, spouse.angle)];
    const wraps = high - low > 180;
    return nodes.some(
      (other) =>
        other.ring === node.ring &&
        other !== node &&
        other !== spouse &&
        // Ďalší partner toho istého človeka smie stáť medzi nimi.
        !(other.kind === "partner" && other.from === spouse.id) &&
        (wraps ? other.angle > high || other.angle < low : other.angle > low && other.angle < high),
    );
  });
}

describe("layoutConstellation – pásma hviezd", () => {
  // Stred má 3 synov a každý z nich 20 detí: 60 vnúčat na 2. dráhe.
  const sons = [2, 3, 4];
  const people = [person(1), ...sons.map((id) => person(id, 1))];
  sons.forEach((son, position) => {
    for (let child = 0; child < 20; child++) people.push(person(100 + position * 20 + child, son));
  });
  const index = indexFamily({ people, partnerships: [] });
  const layout = layoutConstellation(index, 1);
  const grandchildren = layout.nodes.filter((node) => node.ring === 2);

  it("je zakaždým rovnaký (server aj prehliadač)", () => {
    expect(layoutConstellation(index, 1).nodes).toEqual(layout.nodes);
  });

  it("stred a 1. dráha ostávajú presne na kružnici", () => {
    for (const node of layout.nodes.filter((node) => node.ring <= 1)) expect(Math.hypot(node.x, node.y)).toBeCloseTo(ringRadius(node.ring), 1);
  });

  it("vnúčatá nie sú na jednej kružnici, ale v úzkom páse okolo nej", () => {
    const radii = new Set(grandchildren.map((node) => Math.round(Math.hypot(node.x, node.y))));
    expect(radii.size).toBeGreaterThan(20);
    for (const node of grandchildren) expect(drift(node)).toBeLessThanOrEqual(BAND_WIDTH + 0.01);
  });

  it("vnúčatá sú od seba aspoň o minimálny oblúk a ostávajú pri svojom otcovi", () => {
    expect(grandchildren).toHaveLength(60);
    expect(tightestNeighbours(layout.nodes)).toBeGreaterThan(0.98);
    // Poradie vetiev sa zachová: deti jedného syna tvoria súvislý úsek dráhy.
    const order = [...grandchildren].sort((left, right) => left.angle - right.angle).map((node) => node.from);
    const changes = order.filter((from, position) => from !== order[(position + 1) % order.length]).length;
    expect(changes).toBe(3);
  });
});

describe("layoutConstellation – páry na hustej dráhe", () => {
  // Stred má 2 synov, každý 12 detí a každé dieťa partnera: 48 ľudí na 2. dráhe sa musí rozostúpiť.
  const people = [person(1), person(2, 1), person(3, 1)];
  const partnerships: Partnership[] = [];
  [2, 3].forEach((son, position) => {
    for (let child = 0; child < 12; child++) {
      const id = 100 + position * 12 + child;
      people.push(person(id, son), person(id + 400));
      partnerships.push({ id: `p${id}`, a: id, b: id + 400, kind: "marriage", weddingText: null, weddingPlace: null });
    }
  });
  const { nodes } = layoutConstellation(indexFamily({ people, partnerships }), 1);

  it("partneri ostávajú hneď vedľa seba a susedia sa neprekrývajú", () => {
    const partners = nodes.filter((node) => node.kind === "partner");
    expect(partners).toHaveLength(24);
    for (const partner of partners) expect(partner.ring).toBe(2);
    expect(separatedCouples(nodes)).toEqual([]);
    expect(tightestNeighbours(nodes)).toBeGreaterThan(0.98);
  });
});

describe("layoutConstellation – manželské čiary mimo stromu", () => {
  // Stred 1 s manželkou 4; rodičia 2 a 3 aj rodičia manželky 5 a 6 sú manželia.
  const people = [
    { ...person(1, 2), motherId: 3 },
    person(2),
    person(3),
    { ...person(4, 5), motherId: 6 },
    person(5),
    person(6),
  ];
  const partnership = (a: number, b: number) => ({ id: `${a}-${b}`, a, b, kind: "marriage" as const, weddingText: null, weddingPlace: null });
  const layout = layoutConstellation(indexFamily({ people, partnerships: [partnership(2, 3), partnership(1, 4), partnership(5, 6)] }), 1);

  it("spojí manželov, ku ktorým strom vedie cez ich dieťa", () => {
    expect(layout.byId.get(3)).toMatchObject({ from: 1, kind: "parent" });
    expect(layout.byId.get(6)).toMatchObject({ from: 4, kind: "parent" });
    expect(layout.partnerLinks).toEqual(expect.arrayContaining([[2, 3], [5, 6]]));
  });

  it("nezdvojí manželskú čiaru, ktorú už nakreslil strom", () => {
    expect(layout.byId.get(4)).toMatchObject({ from: 1, kind: "partner" });
    expect(layout.partnerLinks).toHaveLength(2);
  });
});

describe("spreadAngles", () => {
  it("dostatočne vzdialené uhly nechá tak", () => {
    expect(spreadAngles([-90, 0, 90, 180], 10)).toEqual([-90, 0, 90, 180]);
  });

  it("natlačený zhluk rozostúpi symetricky okolo jeho stredu a zachová poradie", () => {
    const result = spreadAngles([12, 10, 11, 100], 4);
    expect(result[1]).toBeCloseTo(7);
    expect(result[2]).toBeCloseTo(11);
    expect(result[0]).toBeCloseTo(15);
    expect(result[3]).toBe(100);
  });

  it("zhluk cez 180° rozostúpi cez rez a výsledok ostane v (−180, 180]", () => {
    const result = spreadAngles([179, -179, 180], 6);
    expect(result).toEqual([expect.closeTo(174, 5), expect.closeTo(-174, 5), expect.closeTo(180, 5)]);
  });

  it("pri rovnakých uhloch zachová poradie zo vstupu", () => {
    const result = spreadAngles([50, 50, 50], 4);
    expect(result[0]).toBeLessThan(result[1]);
    expect(result[1]).toBeLessThan(result[2]);
  });

  it("keď sa rozostup nezmestí, rozloží uhly rovnomerne", () => {
    const result = spreadAngles([0, 1, 2, 3], 120).map((angle) => ((angle % 360) + 360) % 360).sort((a, b) => a - b);
    for (let position = 1; position < result.length; position++) expect(result[position] - result[position - 1]).toBeCloseTo(90);
  });
});

// data/osoby.csv nie je v gite; skipIf telo describe aj tak spustí, preto návrat bez fixture.
const hasFixture = fs.existsSync(CSV_PATH);
describe.skipIf(!hasFixture)("layoutConstellation", () => {
  if (!hasFixture) return;
  const { graph } = loadFixture();
  const index = indexFamily(graph);
  const layout = layoutConstellation(index, 1);
  const at = (id: number) => layout.byId.get(id)!;

  it("prvá dráha: rodičia hore, manželka vpravo, sestra vľavo, deti dole", () => {
    expect(at(1)).toMatchObject({ ring: 0, x: 0, y: 0 });
    for (const id of [3, 4]) expect(at(id)).toMatchObject({ ring: 1, kind: "parent" });
    expect(at(3).y).toBeLessThan(0);
    expect(at(3).x).toBeLessThan(at(4).x);
    expect(at(59)).toMatchObject({ ring: 1, kind: "partner" });
    expect(at(59).x).toBeGreaterThan(100);
    expect(at(2)).toMatchObject({ ring: 1, kind: "sibling" });
    expect(at(2).x).toBeLessThan(-100);
    for (const id of [60, 64]) expect(at(id)).toMatchObject({ ring: 1, kind: "child" });
    expect(at(60).y).toBeGreaterThan(0);
    // Staršia dcéra vľavo od mladšieho syna.
    expect(at(60).x).toBeLessThan(at(64).x);
  });

  it("vonkajšie dráhy vychádzajú z príslušnej osoby", () => {
    expect(at(5)).toMatchObject({ ring: 2, from: 3, kind: "parent" });
    expect(at(72)).toMatchObject({ ring: 2, from: 3, kind: "sibling" });
    expect(at(62)).toMatchObject({ ring: 2, from: 60, kind: "child" });
    expect(at(103)).toMatchObject({ ring: 2, from: 59, kind: "parent" });
    expect(pathFromCenter(layout, 74)).toEqual([1, 3, 72, 74]);
  });

  it("obsahuje všetkých prepojených ľudí a pozná hĺbku predkov", () => {
    const linked = graph.people.filter((person) => person.givenName || person.surname);
    expect(layout.nodes.length).toBe(linked.length);
    expect(layout.maxAncestorRing).toBe(5);
  });

  it("pri žiadnej osobe v strede sa susedia neprekrývajú, ostávajú v páse a partneri pri sebe", () => {
    for (const centerId of index.byId.keys()) {
      const { nodes } = layoutConstellation(index, centerId);
      expect(tightestNeighbours(nodes), `stred ${centerId}`).toBeGreaterThan(0.98);
      for (const node of nodes) if (node.ring >= 2) expect(drift(node), `stred ${centerId}, osoba ${node.id}`).toBeLessThanOrEqual(BAND_WIDTH + 0.01);
      expect(separatedCouples(nodes).map((node) => node.id), `stred ${centerId}`).toEqual([]);
    }
  });
});

import { describe, expect, it } from "vitest";
import { UserError } from "./errors";
import { applyLink, coParentsWithoutPartnership, planLink, planUnlink, suggestLinks, type LinkGraph } from "./relations";

// Peter (3) je syn Jána (1) a Márie (2), tí ešte nie sú zapísaní ako pár.
// Eva (4) je Petrova sestra len cez matku, Ondrej (5) je Petrov syn, Zuzana (6) nikoho nemá.
const graph: LinkGraph = {
  people: [
    { id: 1, gender: "M", fatherId: null, motherId: null },
    { id: 2, gender: "Ž", fatherId: null, motherId: null },
    { id: 3, gender: "M", fatherId: 1, motherId: 2 },
    { id: 4, gender: "Ž", fatherId: null, motherId: 2 },
    { id: 5, gender: "M", fatherId: 3, motherId: null },
    { id: 6, gender: null, fatherId: null, motherId: null },
  ],
  partnerships: [],
};

describe("planLink", () => {
  it("spojí rodičov dieťaťa ako pár", () => {
    expect(planLink(graph, 2, "partner", 1)).toEqual({ parentLinks: [], partnership: { a: 2, b: 1 }, setGender: null });
    const married = applyLink(graph, planLink(graph, 2, "partner", 1));
    expect(() => planLink(married, 1, "partner", 2)).toThrow(/už sú zapísaní ako pár/);
  });

  it("existujúca osoba ako otec; bez pohlavia ho dostane", () => {
    expect(planLink(graph, 4, "father", 1).parentLinks).toEqual([{ childId: 4, slot: "father", parentId: 1 }]);
    expect(planLink(graph, 4, "father", 6).setGender).toEqual({ id: 6, gender: "M" });
    expect(() => planLink(graph, 4, "father", 2)).toThrow(/je žena/);
    expect(() => planLink(graph, 3, "father", 6)).toThrow(/Otec je už zapísaný/);
  });

  it("dieťa doplní len prázdne miesto rodiča, obsadené neprepíše", () => {
    expect(planLink(graph, 1, "child", 4).parentLinks).toEqual([{ childId: 4, slot: "father", parentId: 1 }]);
    expect(planLink(graph, 1, "child", 4, 2).parentLinks).toEqual([{ childId: 4, slot: "father", parentId: 1 }]);
    expect(() => planLink(graph, 6, "child", 4)).toThrow(/pohlavie rodiča/);
    expect(() => planLink(graph, 2, "child", 3)).toThrow(/už v rodokmeni je/);
  });

  it("súrodenec dostane rodičov osoby; iný zapísaný rodič je chyba", () => {
    expect(planLink(graph, 3, "sibling", 6).parentLinks).toEqual([
      { childId: 6, slot: "father", parentId: 1 },
      { childId: 6, slot: "mother", parentId: 2 },
    ]);
    expect(planLink(graph, 3, "sibling", 4).parentLinks).toEqual([{ childId: 4, slot: "father", parentId: 1 }]);
    expect(() => planLink(graph, 6, "sibling", 1)).toThrow(expect.objectContaining({ code: "needs-parent" }));
  });

  it("nikto nesmie byť sám sebe predkom", () => {
    expect(() => planLink(graph, 1, "father", 5)).toThrow(/sám sebe predkom/);
    expect(() => planLink(graph, 5, "child", 1)).toThrow(/sám sebe predkom/);
    expect(() => planLink(graph, 3, "partner", 3)).toThrow(UserError);
    expect(() => planLink(graph, 3, "partner", 2)).toThrow(/Rodič a jeho potomok/);
    expect(() => planLink(graph, 1, "partner", 5)).toThrow(/Rodič a jeho potomok/);
  });
});

describe("návrhy", () => {
  it("partner = s kým má osoba spoločné dieťa", () => {
    expect(coParentsWithoutPartnership(graph, 2)).toEqual([{ otherId: 1, childIds: [3] }]);
    expect(suggestLinks(graph, 2, "partner")).toEqual([1]);
  });

  it("otec = otec súrodenca s tou istou matkou", () => {
    expect(suggestLinks(graph, 4, "father")).toEqual([1]);
  });

  it("dieťa = dieťa partnera, ktoré túto osobu ešte nemá", () => {
    const married = applyLink(graph, planLink(graph, 2, "partner", 1));
    expect(suggestLinks(married, 1, "child")).toEqual([4]);
  });
});

describe("planUnlink", () => {
  it("odpojí rodiča, dieťa aj partnera; neexistujúcu väzbu odmietne", () => {
    expect(planUnlink(graph, 3, "father", 1)).toEqual({ kind: "parent", childId: 3, slot: "father" });
    expect(planUnlink(graph, 2, "child", 3)).toEqual({ kind: "parent", childId: 3, slot: "mother" });
    expect(() => planUnlink(graph, 3, "mother", 1)).toThrow(/už v rodokmeni nie je/);
    expect(() => planUnlink(graph, 1, "partner", 2)).toThrow(/už v rodokmeni nie je/);
    const married = applyLink(graph, planLink(graph, 2, "partner", 1));
    expect(planUnlink(married, 1, "partner", 2)).toEqual({ kind: "partnership", a: 1, b: 2 });
  });
});

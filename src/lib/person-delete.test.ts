import { describe, expect, it } from "vitest";
import { indexFamily, type FamilyGraph, type Person } from "./family";
import { confirmsName, deletionImpact } from "./person-delete";

const person = (id: number, givenName: string, gender: "M" | "Ž", fatherId: number | null = null, motherId: number | null = null): Person => ({
  id,
  title: null,
  givenName,
  surname: "Novák",
  birthSurname: null,
  gender,
  birthText: null,
  birthPlace: null,
  deathText: null,
  deathPlace: null,
  occupation: null,
  fatherId,
  motherId,
  photoCount: 0,
  documentCount: 0,
  portraitId: null,
});

const graph: FamilyGraph = {
  people: [person(1, "Ján", "M"), person(2, "Mária", "Ž"), person(3, "Peter", "M", 1, 2), person(4, "Eva", "Ž", 1, 2)],
  partnerships: [{ id: "p", a: 1, b: 2, kind: "marriage", weddingText: null, weddingPlace: null }],
};

describe("confirmsName", () => {
  it("celé meno, bez ohľadu na diakritiku, veľkosť písmen a medzery", () => {
    expect(confirmsName("jan  novak ", "Ján Novák")).toBe(true);
    expect(confirmsName("Ján", "Ján Novák")).toBe(false);
    expect(confirmsName("", "")).toBe(false);
  });
});

describe("deletionImpact", () => {
  it("vymenuje deti, manželstvo a fotky", () => {
    expect(deletionImpact(indexFamily(graph), 1, { photos: 3, hasStory: false })).toEqual([
      "2 deti (Peter Novák, Eva Novák) stratia otca.",
      "Manželstvo s osobou Mária Novák sa prestane zobrazovať.",
      "Na 3 fotkách už nebude označený – fotky ostanú.",
    ]);
    expect(deletionImpact(indexFamily(graph), 3, { photos: 0, hasStory: true })).toEqual([
      "Zmizne zo zoznamu detí: Ján Novák, Mária Novák.",
      "Príbeh osoby sa skryje spolu s ňou.",
    ]);
  });
});

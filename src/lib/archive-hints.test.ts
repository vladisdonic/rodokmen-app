import { describe, expect, it } from "vitest";
import { archiveHints } from "./archive-hints";
import { indexFamily, type Person } from "./family";

const base: Omit<Person, "id" | "givenName" | "surname"> = {
  title: null,
  birthSurname: null,
  gender: "M",
  birthText: null,
  birthPlace: null,
  deathText: null,
  deathPlace: null,
  occupation: null,
  fatherId: null,
  motherId: null,
  photoCount: 0,
  documentCount: 0,
  portraitId: null,
};

describe("archiveHints", () => {
  const index = indexFamily({
    people: [
      { ...base, id: 7, givenName: "Gustáv", surname: "Hudák", birthText: "8. 8. 1897", deathPlace: "Košice" },
      { ...base, id: 8, givenName: "Mária", surname: "Hudáková", gender: "Ž", birthText: "10. 9. 1907" },
      { ...base, id: 9, givenName: "(neznámy)", surname: "Vlkovsky" },
      { ...base, id: 1, givenName: "Marián", surname: "Novák", birthText: "21. 11. 1966" },
      { ...base, id: 41, givenName: "Nataša", surname: "Kováčová", gender: "Ž", birthText: "1935", deathText: "1998" },
      { ...base, id: 43, givenName: "Ján", surname: "Kováč", birthText: "1928", deathText: "1986" },
    ],
    partnerships: [
      { id: "p", a: 7, b: 8, kind: "marriage", weddingText: null, weddingPlace: null },
      { id: "b", a: 41, b: 43, kind: "marriage", weddingText: null, weddingPlace: null },
    ],
  });

  it("navrhne chýbajúce úmrtie, sobáš, meno a poznámku", () => {
    const hints = archiveHints(index, new Map([[1, "Rodné priezvisko overiť"]]));
    expect(hints.map((hint) => hint.key)).toEqual(["death-7", "wedding-p", "death-8", "wedding-b", "note-1", "name-9"]);
    expect(hints[0]).toMatchObject({ title: "Úmrtný záznam: Gustáv Hudák", docType: "death" });
    expect(hints[0].why).toContain("Košice");
    expect(hints[1]).toMatchObject({ title: "Sobáš: Gustáv a Mária Hudák", personIds: [7, 8] });
    expect(hints.find((hint) => hint.key === "wedding-b")?.title).toBe("Sobáš: Nataša a Ján Kováč");
  });
});

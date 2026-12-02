import { describe, expect, it } from "vitest";
import { indexFamily, type Person } from "./family";
import { lifeEvents } from "./life-events";

const base: Omit<Person, "id" | "givenName" | "surname" | "gender"> = {
  title: null,
  birthSurname: null,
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

const index = indexFamily({
  people: [
    { ...base, id: 3, givenName: "Ján", surname: "Novák", gender: "M", birthText: "16. 6. 1936", birthPlace: "Trebišov", deathText: "11. 3. 2022", deathPlace: "Michalovce" },
    { ...base, id: 4, givenName: "Jana", surname: "Nováková", birthSurname: "Hudáková", gender: "Ž", birthText: "11. 3. 1945" },
    { ...base, id: 1, givenName: "Marián", surname: "Novák", gender: "M", birthText: "21. 11. 1966", birthPlace: "Michalovce", fatherId: 3, motherId: 4 },
    { ...base, id: 2, givenName: "Katarína", surname: "Ivanová", gender: "Ž", birthText: "9. 8. 1975", birthPlace: "Michalovce", fatherId: 3, motherId: 4 },
  ],
  partnerships: [{ id: "p", a: 3, b: 4, kind: "marriage", weddingText: "14. 9. 1965", weddingPlace: null }],
});

describe("lifeEvents", () => {
  it("poradie a texty ako v návrhu", () => {
    expect(lifeEvents(index, 3, 1, "Michalovce")).toEqual([
      { year: 1936, kind: "birth", what: "Narodil sa", place: "Trebišov, 16. 6." },
      { year: 1965, kind: "wedding", what: "Sobáš: Jana Hudáková", place: "14. 9. · miesto doplniť" },
      { year: 1966, kind: "child", what: "Narodil sa syn Marián", place: "Michalovce", isViewer: true },
      { year: 1975, kind: "child", what: "Narodila sa dcéra Katarína", place: "Michalovce", isViewer: false },
      { year: 2022, kind: "death", what: "Zomrel", place: "Michalovce, 11. 3. · pochovaný tamtiež" },
    ]);
  });
});

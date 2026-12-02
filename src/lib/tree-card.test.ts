import { describe, expect, it } from "vitest";
import { indexFamily, type Person } from "./family";
import { treeCardText } from "./tree-card";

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

const people: Person[] = [
  { ...base, id: 1, givenName: "Ján", surname: "Novák", birthText: "16. 6. 1936", deathText: "11. 3. 2022" },
  { ...base, id: 2, givenName: "Marián", surname: "Novák", birthText: "1966", fatherId: 1 },
  { ...base, id: 3, givenName: "(neznámy)", surname: "Vlkovsky" },
];
const index = indexFamily({ people, partnerships: [] });

describe("treeCardText", () => {
  it("pozerajúci v strede je „vy“, ostatní vzťahom k stredu", () => {
    expect(treeCardText(index, "alive", 2, 2, 2).role).toBe("vy");
    const father = treeCardText(index, "deceased", 2, 2, 1);
    expect(father).toMatchObject({ given: "Ján", surname: "Novák", role: "otec", years: "1936 – 2022" });
    expect(father.label).toBe("Ján Novák, otec, 1936 – 2022");
  });

  it("pozerajúci mimo stredu si drží „vy“, stred ukazuje vzťah k pozerajúcemu", () => {
    expect(treeCardText(index, "alive", 2, 1, 2).role).toBe("syn · vy");
    expect(treeCardText(index, "deceased", 2, 1, 1).role).toBe("váš otec");
  });

  it("nemenovaná osoba má „doplniť meno“ aj v popise pre čítačky", () => {
    const card = treeCardText(index, "unknown", 2, 2, 3);
    expect(card).toMatchObject({ unnamed: true, given: "doplniť meno", surname: "Vlkovsky", role: "", years: "" });
    expect(card.label).toBe("Vlkovsky, doplniť meno");
  });
});

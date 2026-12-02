import { describe, expect, it } from "vitest";
import { indexFamily, type Person } from "./family";
import { buildSearchItems, displayName, initials, lifeStatuses, lifespan } from "./people";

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
  { ...base, id: 1, givenName: "Alojz", surname: "Hudak" },
  { ...base, id: 2, givenName: "Gustáv", surname: "Hudák", birthText: "8. 8. 1897", fatherId: 1 },
  { ...base, id: 3, givenName: "Ján", surname: "Novák", birthText: "16. 6. 1936", deathText: "11. 3. 2022" },
  { ...base, id: 4, givenName: "Eva", surname: "Tóthová", gender: "Ž", birthText: "22. 12. 2023" },
  { ...base, id: 5, givenName: "(neznámy)", surname: "Vlkovsky" },
  { ...base, id: 6, givenName: "(neznáma)", surname: "", gender: "Ž" },
];

describe("people", () => {
  const index = indexFamily({ people, partnerships: [] });
  const statuses = lifeStatuses(index);

  it("stav podľa dátumov a odhadu", () => {
    expect(statuses.get(1)).toBe("deceased");
    expect(statuses.get(2)).toBe("deceased");
    expect(statuses.get(3)).toBe("deceased");
    expect(statuses.get(4)).toBe("alive");
    expect(statuses.get(5)).toBe("unknown");
  });

  it("mená zástupných osôb", () => {
    expect(displayName(people[4])).toBe("Vlkovsky");
    expect(displayName(people[5])).toBe("neznáma");
    expect(initials(people[2])).toBe("JN");
    expect(initials(people[4])).toBe("V");
  });

  it("životné roky", () => {
    expect(lifespan(people[2], "deceased")).toBe("1936 – 2022");
    expect(lifespan(people[1], "deceased")).toBe("1897 – ?");
    expect(lifespan(people[3], "alive")).toBe("nar. 2023");
  });

  it("rodné priezvisko vo výsledkoch hľadania", () => {
    const married: Person = { ...base, id: 7, givenName: "Helena", surname: "Tóthová", birthSurname: "Nováková", gender: "Ž" };
    const items = buildSearchItems(indexFamily({ people: [married, { ...people[2], birthSurname: "Novák" }], partnerships: [] }));
    expect(items.find((item) => item.id === 7)?.meta.startsWith("rod. Nováková")).toBe(true);
    expect(items.find((item) => item.id === 3)?.meta).not.toContain("rod.");
  });
});

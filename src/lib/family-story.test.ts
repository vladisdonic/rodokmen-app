import { describe, expect, it } from "vitest";
import { eventAt, familyName, familyNameGenitive, lineOf, migrationRoutes, storyEvents, storyPeople, surnameRoot } from "./family-story";
import { indexFamily, type Person } from "./family";
import { findPlace } from "./places";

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
    { ...base, id: 5, givenName: "Michal", surname: "Novák", gender: "M", birthText: "1906", birthPlace: "Dúbravka, okr. Michalovce", deathText: "1968" },
    { ...base, id: 3, givenName: "Ján", surname: "Novák", gender: "M", birthText: "1936", birthPlace: "Trebišov", fatherId: 5 },
    { ...base, id: 7, givenName: "Gustáv", surname: "Hudák", gender: "M", birthText: "1897", birthPlace: "Mostkovice" },
    { ...base, id: 4, givenName: "Jana", surname: "Nováková", birthSurname: "Hudáková", gender: "Ž", birthText: "1945", birthPlace: "Ružomberok", fatherId: 7 },
    { ...base, id: 1, givenName: "Marián", surname: "Novák", gender: "M", birthText: "1966", birthPlace: "Michalovce", fatherId: 3, motherId: 4 },
    { ...base, id: 99, givenName: "Cudzí", surname: "Človek", gender: "M", birthText: "1950", birthPlace: "Bratislava" },
  ],
  partnerships: [{ id: "p", a: 3, b: 4, kind: "marriage", weddingText: "14. 9. 1965", weddingPlace: "Michalovce" }],
});

describe("family story", () => {
  it("miesta z hárku", () => {
    expect(findPlace("Hlavná 1, 040 01 Košice")?.name).toBe("Košice");
    expect(findPlace("Košice - Šaca")?.name).toBe("Košice");
    expect(findPlace("okres Trebišov (približne)")).toMatchObject({ name: "Trebišov", fuzzy: true });
    expect(findPlace("Hraň (Seč. Polianka?)")).toMatchObject({ name: "Hraň", fuzzy: true });
    expect(findPlace("Dúbravka, okr. Michalovce")).toMatchObject({ name: "Dúbravka" });
    expect(findPlace("Dúbravka, okr. Michalovce")?.fuzzy).toBeFalsy();
    expect(findPlace("južné Poľsko")?.fuzzy).toBe(true);
    expect(findPlace("Atlantída")).toBeNull();
  });

  it("rody po otcovi", () => {
    expect(surnameRoot("Hudáková")).toBe("Hudák");
    expect(surnameRoot("Vlkovska")).toBe("Vlkovsky");
    expect(familyName("Novák")).toBe("Novákovci");
    expect(familyName("Vlkovsky")).toBe("Vlkovski");
    expect(familyNameGenitive("Novákovci")).toBe("Novákovcov");
    expect(familyNameGenitive("Vlkovski")).toBe("Vlkovskich");
    expect(lineOf(index, 4)).toBe("Hudák");
    expect(lineOf(index, 1)).toBe("Novák");
  });

  it("priama línia a trasy", () => {
    const ids = storyPeople(index, 1, "direct");
    expect(ids.sort((a, b) => a - b)).toEqual([1, 3, 4, 5, 7]);
    const events = storyEvents(index, ids);
    expect(eventAt(events, 1945)?.text).toBe("Narodila sa Jana Nováková");
    const routes = migrationRoutes(index, events, 1);
    expect(routes[0]).toMatchObject({ label: "Novákovci" });
    expect(routes[0].stops.map((stop) => stop.place.name)).toEqual(["Dúbravka", "Trebišov", "Michalovce"]);
    expect(routes[1].stops.map((stop) => stop.place.name)).toEqual(["Mostkovice", "Ružomberok"]);
  });
});

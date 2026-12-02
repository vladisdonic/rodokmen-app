import { describe, expect, it } from "vitest";
import { planMerge } from "./merge-plan.mjs";

function sheetPerson(sheetId, givenName, surname, extra = {}) {
  return {
    sheetId,
    title: null,
    givenName,
    surname,
    birthSurname: null,
    gender: null,
    birthText: null,
    birthPlace: null,
    residence: null,
    occupation: null,
    phone: null,
    email: null,
    deathText: null,
    deathPlace: null,
    burialPlace: null,
    notes: null,
    fatherSheetId: null,
    motherSheetId: null,
    partnerSheetId: null,
    weddingText: null,
    weddingPlace: null,
    ...extra,
  };
}

function dbPerson(legacyId, givenName, surname, extra = {}) {
  return {
    id: `db-${legacyId}`,
    legacy_id: legacyId,
    title: null,
    given_name: givenName,
    surname,
    birth_surname: null,
    gender: null,
    birth_text: null,
    birth_place: null,
    residence: null,
    occupation: null,
    phone: null,
    email: null,
    death_text: null,
    death_place: null,
    burial_place: null,
    notes: null,
    father_id: null,
    mother_id: null,
    ...extra,
  };
}

function plan(sheet, people = [], partnerships = [], map = {}) {
  let counter = 0;
  return planMerge({ sheet, db: { people, partnerships }, map, newId: () => `new-${++counter}` });
}

describe("planMerge", () => {
  it("páruje podľa mena a narodenia, DB vyhráva a prázdne polia sa doplnia", () => {
    const result = plan(
      [sheetPerson(68, "Jana", "Nováková", { birthSurname: "Vargaová", birthText: "27. 3. 1967", birthPlace: "Košice", occupation: "učiteľka" })],
      [dbPerson(59, "Jana", "Nováková", { birth_text: "27. 3. 1967", birth_place: "Michalovce" })],
    );
    expect(result.matches).toEqual([expect.objectContaining({ sheetId: 68, how: "meno a narodenie" })]);
    expect(result.personUpdates[0].patch).toEqual({ birth_surname: "Vargaová", occupation: "učiteľka" });
    expect(result.conflicts).toEqual([{ person: "59 Jana Nováková", field: "birth_place", db: "Michalovce", sheet: "Košice" }]);
    expect(result.personCreates).toEqual([]);
  });

  it("páruje cez partnera, keď sa dátum narodenia líši", () => {
    const result = plan(
      [
        sheetPerson(41, "Štefan", "Varga", { birthText: "26. 1. 1934", partnerSheetId: 42 }),
        sheetPerson(42, "Eva", "Vargaová", { birthSurname: "Bieliková", birthText: "22. 4. 1938", partnerSheetId: 41 }),
      ],
      [dbPerson(103, "Štefan", "Varga", { birth_text: "26. 1. 1934" }), dbPerson(102, "Eva", "Vargaová", { birth_text: "23. 4. 1938" })],
      [{ id: "p1", person_a_id: "db-102", person_b_id: "db-103", kind: "marriage", wedding_text: null, wedding_place: null }],
    );
    expect(result.matches.map((item) => [item.sheetId, item.how])).toEqual([
      [41, "meno a narodenie"],
      [42, "cez príbuzného"],
    ]);
    expect(result.conflicts).toContainEqual(expect.objectContaining({ field: "birth_text", db: "23. 4. 1938", sheet: "22. 4. 1938" }));
    expect(result.partnershipCreates).toEqual([]);
  });

  it("dátum sobáša berie od strany s jediným partnerstvom", () => {
    const result = plan([
      sheetPerson(62, "Peter", "Varga", { partnerSheetId: 64, weddingText: "26. 1. 1985", weddingPlace: "Stupava" }),
      sheetPerson(63, "Miloslava", "Vargaová", { partnerSheetId: 62, weddingText: "26. 1. 1985", weddingPlace: "Stupava" }),
      sheetPerson(64, "Marta", "Horáková", { partnerSheetId: 62, weddingText: "2. 9. 2017" }),
    ]);
    const weddings = Object.fromEntries(
      result.partnershipCreates.map(({ label, values }) => [label, [values.wedding_text, values.wedding_place]]),
    );
    expect(weddings).toEqual({
      "#62 Peter Varga a #63 Miloslava Vargaová": ["26. 1. 1985", "Stupava"],
      // Stupava patrí k prvému sobášu Petra, nie k Marte.
      "#62 Peter Varga a #64 Marta Horáková": ["2. 9. 2017", null],
    });
    expect(result.warnings).toHaveLength(1);
  });

  it("partnerstvo bez sobáša spozná podľa slova partner kdekoľvek v poznámke", () => {
    const result = plan([
      sheetPerson(104, "Juliana", "Vargaová", { partnerSheetId: 105 }),
      sheetPerson(105, "Martin", "Jurík", { partnerSheetId: 104, notes: "Sobáš nie je uvedený, preto označený ako partner." }),
    ]);
    expect(result.partnershipCreates[0].values.kind).toBe("partner");
  });

  it("nové osoby dostanú ďalšie legacy_id a rodič sa vloží pred dieťa", () => {
    const result = plan(
      [
        sheetPerson(1, "Dieťa", "Nové", { fatherSheetId: 2, motherSheetId: 3 }),
        sheetPerson(2, "Otec", "Nový"),
        sheetPerson(3, "Mária", "Vargaová", { birthText: "6. 9. 1900" }),
      ],
      [dbPerson(150, "Mária", "Vargaová", { birth_text: "6. 9. 1900" })],
    );
    expect(result.personCreates.map(({ sheetId, values }) => [sheetId, values.legacy_id])).toEqual([
      [2, 152],
      [1, 151],
    ]);
    expect(result.personCreates[1].values).toMatchObject({ father_id: "new-2", mother_id: "db-150" });
    expect(result.map).toEqual({ 1: 151, 2: 152, 3: 150 });
  });

  it("doplní chýbajúceho rodiča existujúcej osobe a hlási iného rodiča ako rozpor", () => {
    const result = plan(
      [
        sheetPerson(26, "Štefan", "Varga", { birthText: "14. 4. 1900" }),
        sheetPerson(41, "Štefan", "Varga", { birthText: "26. 1. 1934", fatherSheetId: 26 }),
        sheetPerson(65, "Peter", "Varga", { birthText: "18. 6. 1963", fatherSheetId: 26 }),
      ],
      [
        dbPerson(103, "Štefan", "Varga", { birth_text: "26. 1. 1934" }),
        dbPerson(104, "Peter", "Varga", { birth_text: "18. 6. 1963", father_id: "db-103" }),
      ],
    );
    expect(result.personUpdates).toEqual([expect.objectContaining({ id: "db-103", patch: { father_id: "new-1" } })]);
    expect(result.conflicts).toContainEqual(expect.objectContaining({ person: "104 Peter Varga", field: "father_id" }));
  });

  it("vynechá väzbu na neexistujúce ID a hlási sobáš bez partnera", () => {
    const result = plan([
      sheetPerson(76, "Karol", "Varga", { fatherSheetId: 999, weddingText: "17. 11. 1979" }),
    ]);
    expect(result.personCreates[0].values.father_id).toBeNull();
    expect(result.warnings).toHaveLength(2);
  });

  it("chyba, keď sa dve osoby z hárku párujú s tou istou osobou v DB", () => {
    const result = plan(
      [sheetPerson(1, "Ján", "Novák", { birthText: "1. 1. 1930" }), sheetPerson(2, "Ján", "Novák", { birthText: "1. 1. 1930" })],
      [dbPerson(3, "Ján", "Novák", { birth_text: "1. 1. 1930" })],
    );
    expect(result.errors).toHaveLength(1);
  });
});

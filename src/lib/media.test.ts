import { describe, expect, it } from "vitest";
import { changedDetails, portraitFirst, sourceLink } from "./media";

describe("portraitFirst", () => {
  it("presunie ilustračný obrázok dopredu a ostatné nechá v poradí", () => {
    expect(portraitFirst(["a", "b", "c", "d"], "c")).toEqual(["c", "a", "b", "d"]);
  });

  it("bez výberu alebo s fotkou, ktorá už k osobe nepatrí, poradie nemení", () => {
    expect(portraitFirst(["a", "b"], null)).toEqual(["a", "b"]);
    expect(portraitFirst(["a", "b"], "x")).toEqual(["a", "b"]);
  });
});

describe("sourceLink", () => {
  it("celý http(s) odkaz bez ohľadu na veľkosť písmen je odkaz", () => {
    expect(sourceLink("https://archiv.example/obec")).toBe("https://archiv.example/obec");
    expect(sourceLink(" HTTPS://Archiv.example ")).toBe("HTTPS://Archiv.example");
  });

  it("text, javascript: a odkaz s medzerou odkazom nie sú", () => {
    expect(sourceLink("album babky Márie")).toBeNull();
    expect(sourceLink("javascript:alert(1)")).toBeNull();
    expect(sourceLink("https://example.sk album")).toBeNull();
    expect(sourceLink("#5 album")).toBeNull();
  });
});

describe("changedDetails", () => {
  const initial = { title: "Svadba", year: "1965", place: "", source: "" };
  const form = (values: Record<string, string>) => {
    const data = new FormData();
    for (const [key, value] of Object.entries(values)) data.set(key, value);
    return data;
  };

  it("pošle len zmenené polia", () => {
    const changed = changedDetails(initial, form({ title: "Svadba", year: "1966", place: "", source: "archív" }));
    expect(Object.fromEntries(changed)).toEqual({ year: "1966", source: "archív" });
  });

  it("bez zmeny je prázdny a vymazanie poľa sa pošle ako prázdny reťazec", () => {
    expect([...changedDetails(initial, form({ title: " Svadba ", year: "1965", place: " ", source: "" }))]).toEqual([]);
    expect(Object.fromEntries(changedDetails(initial, form({ title: "Svadba", year: "", place: "", source: "" })))).toEqual({ year: "" });
  });
});

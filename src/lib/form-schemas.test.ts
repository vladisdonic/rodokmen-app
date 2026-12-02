import { describe, expect, it } from "vitest";
import { mediaSchema, relativeSchema } from "./form-schemas";

const base = { given_name: " Jana ", surname: "Hudáková", gender: "Ž", birth_text: "11.03.1945", birth_place: "" };

describe("relativeSchema", () => {
  it.each(["father", "mother", "partner", "child", "sibling"])("vzťah %s", (relation) => {
    const parsed = relativeSchema.parse({ ...base, relation });
    expect(parsed).toMatchObject({ relation, given_name: "Jana", birth_text: "11. 3. 1945", birth_place: null, kind: "marriage" });
  });

  it("partner so sobášom a partnerstvo bez sobáša", () => {
    expect(relativeSchema.parse({ ...base, relation: "partner", wedding_text: "14.09.1965", wedding_place: "Michalovce" })).toMatchObject({
      wedding_text: "14. 9. 1965",
      wedding_place: "Michalovce",
    });
    expect(relativeSchema.parse({ ...base, relation: "partner", kind: "partner" }).kind).toBe("partner");
  });

  it("odmietne prázdne meno a neznámy vzťah", () => {
    expect(relativeSchema.safeParse({ ...base, relation: "child", given_name: "  " }).success).toBe(false);
    expect(relativeSchema.safeParse({ ...base, relation: "cousin" }).success).toBe(false);
  });
});

describe("mediaSchema", () => {
  it("rok, miesto a zdroj z formulára úpravy", () => {
    expect(mediaSchema.parse({ title: " Svadba ", year: "1965", place: " Trebišov ", source: " album babky Márie " })).toEqual({
      title: "Svadba",
      year: 1965,
      place: "Trebišov",
      source: "album babky Márie",
    });
  });

  it("prázdne pole vymaže hodnotu, chýbajúce pole ju nechá bez zmeny", () => {
    expect(mediaSchema.parse({ year: "", place: "", source: "" })).toEqual({ year: null, place: null, source: null });
    expect(mediaSchema.parse({ place: "Košice" })).toEqual({ place: "Košice" });
  });

  it("odmietne neplatný rok, prázdny názov a príliš dlhý zdroj", () => {
    expect(mediaSchema.safeParse({ year: "abc" }).success).toBe(false);
    expect(mediaSchema.safeParse({ year: "1200" }).success).toBe(false);
    expect(mediaSchema.safeParse({ title: "  " }).success).toBe(false);
    const tooLong = mediaSchema.safeParse({ source: "x".repeat(2001) });
    expect(tooLong.success).toBe(false);
    expect(tooLong.error?.issues[0].message).toBe("Text je príliš dlhý (najviac 2000 znakov).");
  });
});

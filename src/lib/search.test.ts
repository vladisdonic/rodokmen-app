import { describe, expect, it } from "vitest";
import { matchItems, type SearchItem } from "./search";
import { normalize } from "./text";

const item = (id: number, name: string, extra = ""): SearchItem => ({
  id,
  name,
  meta: "",
  terms: normalize(`${name} ${extra}`),
});

// Abecedne zoradené ako z buildSearchItems; Marián je až za ostatnými Novákmi.
const items = [
  item(1, "Alžbeta Nováková"),
  item(2, "Anton Novák"),
  item(3, "Ján Novák"),
  item(4, "Ján Marianov"),
  item(5, "Jana Nováková", "Novák"),
  item(6, "Martin Novák"),
  item(7, "Pavol Novák"),
  item(8, "Peter Novák"),
  item(9, "Rastislav Novák"),
  item(10, "Marián Novák"),
];

describe("matchItems", () => {
  it("dá osobu s celým zhodným menom pred tie, kde je slovo len začiatkom", () => {
    expect(matchItems(items, "Marián Novák", 8)[0].id).toBe(10);
    expect(matchItems(items, "marian novak", 8)[0].id).toBe(10);
    expect(matchItems(items, "novak marian", 8)[0].id).toBe(10);
    expect(matchItems(items, "marian", 8)[0].id).toBe(10);
  });

  it("pri rovnakej zhode necháva pôvodné poradie a oreže na limit", () => {
    expect(matchItems(items, "novak", 3).map(({ id }) => id)).toEqual([2, 3, 6]);
  });

  it("vyžaduje všetky slová a bez dotazu nevráti nič", () => {
    expect(matchItems(items, "jan marianov", 8).map(({ id }) => id)).toEqual([4]);
    expect(matchItems(items, "  ", 8)).toEqual([]);
  });
});

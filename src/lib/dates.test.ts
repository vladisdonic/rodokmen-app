import { describe, expect, it } from "vitest";
import { formatDate, normalizeDateText, parseDateText, yearOf, yearsBetween } from "./dates";

describe("parseDateText", () => {
  it.each([
    ["21. 11. 1966", "21. 11. 1966"],
    ["09.08.1975", "9. 8. 1975"],
    ["1935", "1935"],
    ["13317", "16. 6. 1936"],
    ["44631", "11. 3. 2022"],
    ["2810", "10. 9. 1907"],
    ["", ""],
  ])("%s → %s", (input, expected) => {
    expect(formatDate(parseDateText(input))).toBe(expected);
  });

  it("text bez dátumu je neznámy dátum", () => {
    expect(parseDateText("zomrel")).toEqual({ kind: "unknown" });
    expect(parseDateText("zomrela ")).toEqual({ kind: "unknown" });
    expect(parseDateText(null)).toBeNull();
  });

  it("normalizuje len to, čo vie prečítať", () => {
    expect(normalizeDateText("09.08.1975")).toBe("9. 8. 1975");
    expect(normalizeDateText("zomrel ")).toBe("zomrel");
    expect(normalizeDateText("  ")).toBeNull();
  });

  it("rok a vek", () => {
    expect(yearOf("19.09.1906")).toBe(1906);
    expect(yearsBetween(parseDateText("13317"), parseDateText("44631"))).toBe(85);
    expect(yearsBetween(parseDateText("1935"), parseDateText("1998"))).toBe(63);
  });
});

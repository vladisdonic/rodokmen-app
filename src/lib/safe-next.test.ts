import { describe, expect, it } from "vitest";
import { safeNext } from "./safe-next";

describe("safeNext", () => {
  it("pustí cestu v aplikácii aj s parametrami", () => {
    expect(safeNext("/strom?stred=3")).toBe("/strom?stred=3");
    expect(safeNext("/osoba/72")).toBe("/osoba/72");
  });

  it.each(["//evil.com", "/\\evil.com", "/%5Cevil.com/../\\x", "https://evil.com", "javascript:alert(1)", "/kto-ste"])(
    "%s → /",
    (next) => {
      expect(safeNext(next)).toBe("/");
    },
  );
});

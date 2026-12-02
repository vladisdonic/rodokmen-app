import { describe, expect, it } from "vitest";
import { UserError } from "./errors";
import { parentSlots, siblingParents } from "./parents";

describe("parentSlots", () => {
  const jan = { id: "jan", gender: "M" };
  const jela = { id: "jela", gender: "Ž" };
  const unknown = { id: "x", gender: null };

  it("podľa pohlavia, aj keď ho pozná len jeden z rodičov", () => {
    expect(parentSlots(jan, jela)).toEqual({ father_id: "jan", mother_id: "jela" });
    expect(parentSlots(jela, jan)).toEqual({ mother_id: "jela", father_id: "jan" });
    expect(parentSlots(unknown, jela)).toEqual({ father_id: "x", mother_id: "jela" });
    expect(parentSlots(jan, unknown)).toEqual({ father_id: "jan", mother_id: "x" });
    expect(parentSlots(jela, null)).toEqual({ mother_id: "jela" });
  });

  it("radšej chyba, než ticho prepísať rodiča", () => {
    expect(() => parentSlots(unknown, null)).toThrow(UserError);
    expect(() => parentSlots(unknown, { id: "y", gender: null })).toThrow(UserError);
    expect(() => parentSlots(jan, { id: "y", gender: "M" })).toThrow(/rovnaké pohlavie/);
  });
});

describe("siblingParents", () => {
  it("tí istí rodičia, aj keď je zapísaný len jeden", () => {
    expect(siblingParents({ father_id: "jan", mother_id: "jela" })).toEqual({ father_id: "jan", mother_id: "jela" });
    expect(siblingParents({ father_id: null, mother_id: "jela" })).toEqual({ mother_id: "jela" });
  });

  it("bez rodičov chyba s kódom, aby formulár ponúkol pridať rodiča", () => {
    expect(() => siblingParents({ father_id: null, mother_id: null })).toThrow(
      expect.objectContaining({ code: "needs-parent" }),
    );
  });
});

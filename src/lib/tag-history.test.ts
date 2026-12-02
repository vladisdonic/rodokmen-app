import { describe, expect, it } from "vitest";
import { boxChange, guestLabelsFromChanges } from "./tag-history";

describe("boxChange", () => {
  it("bez zmeny polohy null", () => {
    expect(boxChange({ label: "a" }, { label: "b" })).toBeNull();
  });

  it("doplnená, zrušená a presunutá celá poloha", () => {
    const none = { x: null, y: null, w: null, h: null };
    const box = { x: 0.1, y: 0.2, w: 0.1, h: 0.1 };
    expect(boxChange(none, box)).toBe("added");
    expect(boxChange(box, none)).toBe("removed");
    expect(boxChange(box, { ...box, x: 0.3 })).toBe("moved");
  });

  it("presun len vo výške (x sa nezmenilo, v zázname chýba) je presun, nie doplnenie", () => {
    expect(boxChange({ media_id: "m", y: 0.2, h: 0.1 }, { media_id: "m", y: 0.4, h: 0.12 })).toBe("moved");
  });
});

describe("guestLabelsFromChanges", () => {
  it("poznámku vezme zo založenia, zmazania aj úpravy, novšia vyhrá", () => {
    const labels = guestLabelsFromChanges([
      { entity: "media_guest", entityId: "g1", before: null, after: { label: "suseda (nové)" } },
      { entity: "media_guest", entityId: "g1", before: { label: "suseda" }, after: { label: "suseda (nové)" } },
      { entity: "media_guest", entityId: "g2", before: { label: "pán farár", x: 0.1 }, after: null },
      { entity: "media_guest", entityId: "g3", before: { media_id: "m", y: 0.1 }, after: { media_id: "m", y: 0.2 } },
      { entity: "media", entityId: "m", before: null, after: { title: "Svadba" } },
    ]);
    expect(labels.get("g1")).toBe("suseda (nové)");
    expect(labels.get("g2")).toBe("pán farár");
    expect(labels.has("g3")).toBe(false);
    expect(labels.has("m")).toBe(false);
  });
});

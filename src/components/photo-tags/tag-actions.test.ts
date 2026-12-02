import { beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({
  tagPerson: vi.fn(),
  setPersonBox: vi.fn(),
  setGuestBox: vi.fn(),
  untagPerson: vi.fn(),
  removeGuest: vi.fn(),
}));
vi.mock("@/app/actions/edits", () => actions);

const { moveTag, removeTag } = await import("./tag-actions");

const box = { x: 0.1, y: 0.1, w: 0.2, h: 0.2 };

describe("moveTag", () => {
  beforeEach(() => vi.clearAllMocks());

  it("presun osoby len mení polohu existujúceho označenia, nikdy ju znova neoznačí", () => {
    moveTag("m1", { kind: "person", key: "p:7", personId: 7, box: null }, box);
    expect(actions.setPersonBox).toHaveBeenCalledWith("m1", 7, box);
    expect(actions.tagPerson).not.toHaveBeenCalled();
  });

  it("presun človeka mimo rodokmeňa ide cez jeho id", () => {
    moveTag("m1", { kind: "guest", key: "g:g1", guestId: "g1", label: "suseda", box: null }, box);
    expect(actions.setGuestBox).toHaveBeenCalledWith("g1", box);
  });
});

describe("removeTag", () => {
  it("odoberie osobu aj človeka mimo rodokmeňa správnou akciou", () => {
    removeTag("m1", { kind: "person", key: "p:7", personId: 7, box: null });
    removeTag("m1", { kind: "guest", key: "g:g1", guestId: "g1", label: "suseda", box: null });
    expect(actions.untagPerson).toHaveBeenCalledWith("m1", 7);
    expect(actions.removeGuest).toHaveBeenCalledWith("g1");
  });
});

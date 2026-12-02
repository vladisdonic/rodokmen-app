import { describe, expect, it } from "vitest";
import { signTicket, verifyTicket, type VideoTicket } from "./upload-ticket";

const key = Buffer.from("test-key");
const now = Date.UTC(2026, 10, 6, 12);
const ticket: VideoTicket = { id: "8f0c2b1e-4b5d-4e4f-9a7b-2c3d4e5f6a7b", type: "video/mp4", size: 1234, exp: now / 1000 + 60 };

describe("video ticket", () => {
  it("vydaný lístok sa overí", () => {
    expect(verifyTicket(signTicket(ticket, key), now, key)).toEqual(ticket);
  });

  it("upravený obsah (iné id videa) neprejde", () => {
    const [, sig] = signTicket(ticket, key).split(".");
    const forged = Buffer.from(JSON.stringify({ ...ticket, id: "00000000-0000-4000-8000-000000000000" })).toString("base64url");
    expect(verifyTicket(`${forged}.${sig}`, now, key)).toBeNull();
  });

  it("lístok podpísaný iným kľúčom neprejde", () => {
    expect(verifyTicket(signTicket(ticket, Buffer.from("other")), now, key)).toBeNull();
  });

  it("lístok po platnosti neprejde", () => {
    expect(verifyTicket(signTicket(ticket, key), now + 61_000, key)).toBeNull();
  });

  it("holé UUID alebo poškodený text neprejde", () => {
    expect(verifyTicket(ticket.id, now, key)).toBeNull();
    expect(verifyTicket("a.b.c", now, key)).toBeNull();
    expect(verifyTicket("", now, key)).toBeNull();
  });
});

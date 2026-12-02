import { afterEach, describe, expect, it, vi } from "vitest";
import { putWithProgress } from "./video-upload";

class FakeXhr {
  static sent = 0;
  upload = { onprogress: null };
  open() {}
  setRequestHeader() {}
  abort() {}
  send() {
    FakeXhr.sent++;
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
  FakeXhr.sent = 0;
});

describe("putWithProgress", () => {
  it("už zrušené nahrávanie nezačne a skončí ako AbortError", async () => {
    vi.stubGlobal("XMLHttpRequest", FakeXhr);
    const abort = new AbortController();
    abort.abort();
    const file = new File(["x"], "film.mp4", { type: "video/mp4" });
    await expect(putWithProgress("https://storage.example.invalid/u", file, "video/mp4", () => {}, abort.signal)).rejects.toMatchObject({
      name: "AbortError",
    });
    expect(FakeXhr.sent).toBe(0);
  });

  it("bez zrušenia súbor odošle", () => {
    vi.stubGlobal("XMLHttpRequest", FakeXhr);
    void putWithProgress("https://storage.example.invalid/u", new File(["x"], "a.mp4"), "video/mp4", () => {});
    expect(FakeXhr.sent).toBe(1);
  });
});

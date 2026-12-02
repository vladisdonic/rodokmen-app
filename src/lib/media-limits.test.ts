import { describe, expect, it } from "vitest";
import { LIMITS, MB, acceptFor, allowedType, posterTime, validateFile, validateUpload, videoExtension } from "./media-limits";

const file = (name: string, type: string, size = 1 * MB) => ({ name, type, size });

describe("allowedType", () => {
  it("prijme bežné formáty fotiek aj videí podľa MIME", () => {
    for (const type of ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif", "image/gif"]) {
      expect(allowedType("photo", file("a", type))).toBe(type);
    }
    for (const type of ["video/mp4", "video/quicktime", "video/webm"]) {
      expect(allowedType("video", file("a", type))).toBe(type);
    }
  });

  it("zjednotí aliasy MIME", () => {
    expect(allowedType("photo", file("a.jpg", "image/jpg"))).toBe("image/jpeg");
    expect(allowedType("video", file("a.m4v", "video/x-m4v"))).toBe("video/mp4");
  });

  it("bez MIME rozhodne prípona (HEIC a MOV na Windows)", () => {
    expect(allowedType("photo", file("IMG_0001.HEIC", ""))).toBe("image/heic");
    expect(allowedType("video", file("IMG_0002.MOV", "application/octet-stream"))).toBe("video/quicktime");
    expect(allowedType("photo", file("scan.tiff", ""))).toBeNull();
  });

  it("neprijme typ iného druhu ani keď prípona sedí", () => {
    expect(allowedType("photo", file("film.mp4", "video/mp4"))).toBeNull();
    expect(allowedType("video", file("fotka.mov", "image/jpeg"))).toBeNull();
    expect(allowedType("photo", file("obrazok.svg", "image/svg+xml"))).toBeNull();
  });
});

describe("validateFile", () => {
  it("rozdelí výber na fotky a videá", () => {
    expect(validateFile(["photo", "video"], file("a.jpg", "image/jpeg"))).toEqual({ ok: true, type: "image/jpeg", kind: "photo" });
    expect(validateFile(["photo", "video"], file("a.mov", ""))).toEqual({ ok: true, type: "video/quicktime", kind: "video" });
  });

  it("iný súbor odmietne so zoznamom povolených formátov", () => {
    expect(validateFile(["photo", "video"], file("a.pdf", "application/pdf"))).toEqual({
      ok: false,
      error: "Nahrať sa dajú fotky (JPEG, PNG, WebP, HEIC, GIF) a videá (MP4, MOV, WebM).",
    });
    expect(validateFile(["document"], file("a.mp4", "video/mp4"))).toEqual({
      ok: false,
      error: "Dokument môže byť PDF, JPEG, PNG, WebP, HEIC.",
    });
  });

  it("veľkosť posúdi podľa zisteného druhu", () => {
    expect(validateFile(["photo", "video"], file("a.mp4", "video/mp4", 100 * MB)).ok).toBe(true);
    expect(validateFile(["photo", "video"], file("a.jpg", "image/jpeg", 100 * MB))).toEqual({ ok: false, error: "Fotka je väčšia ako 25 MB." });
  });
});

describe("validateUpload", () => {
  it("prázdny súbor odmietne", () => {
    expect(validateUpload("photo", file("a.jpg", "image/jpeg", 0))).toEqual({ ok: false, error: "Súbor je prázdny." });
  });

  it("fotku do 25 MB prijme, väčšiu odmietne po slovensky", () => {
    expect(validateUpload("photo", file("a.jpg", "image/jpeg", LIMITS.photoOriginal))).toEqual({ ok: true, type: "image/jpeg" });
    expect(validateUpload("photo", file("a.jpg", "image/jpeg", LIMITS.photoOriginal + 1))).toEqual({
      ok: false,
      error: "Fotka je väčšia ako 25 MB.",
    });
  });

  it("video do 500 MB prijme, väčšie odmietne", () => {
    expect(validateUpload("video", file("a.mp4", "video/mp4", LIMITS.video)).ok).toBe(true);
    const result = validateUpload("video", file("a.mp4", "video/mp4", LIMITS.video + 1));
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error).toMatch(/^Video je väčšie ako 500 MB\./);
  });

  it("PDF má limit server action, sken ako obrázok sa najprv zmenší", () => {
    expect(validateUpload("document", file("sken.jpg", "image/jpeg", 20 * MB)).ok).toBe(true);
    expect(validateUpload("document", file("a.pdf", "application/pdf", 4 * MB)).ok).toBe(true);
    expect(validateUpload("document", file("a.pdf", "application/pdf", 4 * MB + 1))).toEqual({
      ok: false,
      error: "Dokument je väčší ako 4 MB.",
    });
  });

  it("vlastný limit prepíše predvolený (server kontroluje zmenšenú fotku)", () => {
    expect(validateUpload("photo", file("a.jpg", "image/jpeg", 5 * MB), LIMITS.actionFile)).toEqual({
      ok: false,
      error: "Fotka je väčšia ako 4 MB.",
    });
  });

  it("nepodporovaný formát vysvetlí, čo je povolené", () => {
    expect(validateUpload("photo", file("a.bmp", "image/bmp"))).toEqual({
      ok: false,
      error: "Fotka môže byť JPEG, PNG, WebP, HEIC, GIF.",
    });
    expect(validateUpload("video", file("a.avi", "video/x-msvideo"))).toEqual({ ok: false, error: "Video môže byť MP4, MOV, WebM." });
  });
});

describe("acceptFor", () => {
  it("obsahuje MIME aj prípony bez duplicít", () => {
    const accept = acceptFor(["photo", "video"]).split(",");
    expect(accept).toContain("image/heic");
    expect(accept).toContain(".heic");
    expect(accept).toContain(".mov");
    expect(new Set(accept).size).toBe(accept.length);
  });
});

describe("videoExtension a posterTime", () => {
  it("prípona podľa MIME", () => {
    expect(videoExtension("video/quicktime")).toBe("mov");
    expect(videoExtension("video/mp4")).toBe("mp4");
    expect(videoExtension("image/jpeg")).toBeNull();
  });

  it("poster z 1. sekundy, pri krátkom videu z desatiny dĺžky", () => {
    expect(posterTime(60)).toBe(1);
    expect(posterTime(4)).toBeCloseTo(0.4);
    expect(posterTime(Number.NaN)).toBe(0);
    expect(posterTime(Infinity)).toBe(0);
  });
});

import { crc32, deflateSync } from "node:zlib";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { MAX_INPUT_PIXELS, makePoster, makeThumbnail, normalizePhoto } from "./images";
import { PHOTO_MAX_BYTES, PHOTO_MAX_SIDE, POSTER_SIDE, THUMB_SIDE } from "./media-limits";

/** Šum, aby sa JPEG nedal zmenšiť na pár KB a slučka kvality mala čo robiť. */
async function noisyPhoto(width: number, height: number, exif?: Record<string, Record<string, string>>, orientation?: number) {
  const pixels = Buffer.alloc(width * height * 3);
  for (let index = 0; index < pixels.length; index++) pixels[index] = (index * 2654435761) % 251;
  let image = sharp(pixels, { raw: { width, height, channels: 3 } }).jpeg({ quality: 95 });
  if (exif || orientation) image = image.withMetadata({ ...(orientation ? { orientation } : {}), ...(exif ? { exif } : {}) });
  return image.toBuffer();
}

describe("normalizePhoto", () => {
  it("zmenší na 2000 px, dodrží strop veľkosti a vráti JPEG", async () => {
    const { body: output } = await normalizePhoto(await noisyPhoto(3000, 2000));
    const meta = await sharp(output).metadata();
    expect(meta.format).toBe("jpeg");
    expect(Math.max(meta.width!, meta.height!)).toBeLessThanOrEqual(PHOTO_MAX_SIDE);
    expect(output.length).toBeLessThanOrEqual(PHOTO_MAX_BYTES);
  });

  it("uplatní EXIF orientáciu a zahodí metadáta vrátane GPS", async () => {
    // Orientácia 6 = otočiť o 90°: 400×300 na výšku 300×400.
    const input = await noisyPhoto(400, 300, { IFD3: { GPSLatitudeRef: "N", GPSLatitude: "48/1 41/1 0/1" } }, 6);
    expect((await sharp(input).metadata()).exif).toBeDefined();
    const meta = await sharp((await normalizePhoto(input)).body).metadata();
    expect([meta.width, meta.height]).toEqual([300, 400]);
    expect(meta.exif).toBeUndefined();
    expect(meta.orientation).toBeUndefined();
  });

  it("obrovský obrázok (napr. 4 MB PNG 12k × 12k, pod predvoleným limitom sharp) odmietne ešte pred dekódovaním", async () => {
    // Stačí hlavička PNG: sharp kontroluje počet pixelov z nej, dáta už nečíta.
    const chunk = (type: string, data: Buffer) => {
      const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
      const length = Buffer.alloc(4);
      length.writeUInt32BE(data.length);
      const crc = Buffer.alloc(4);
      crc.writeUInt32BE(crc32(body));
      return Buffer.concat([length, body, crc]);
    };
    const header = Buffer.alloc(13);
    header.writeUInt32BE(12_000, 0);
    header.writeUInt32BE(12_000, 4);
    header.set([8, 0, 0, 0, 0], 8); // 8 bit, odtiene sivej
    const png = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk("IHDR", header),
      chunk("IDAT", deflateSync(Buffer.alloc(16))),
      chunk("IEND", Buffer.alloc(0)),
    ]);
    expect(12_000 * 12_000).toBeGreaterThan(MAX_INPUT_PIXELS);
    await expect(normalizePhoto(png)).rejects.toThrow(/pixel limit/i);
  });

  it("malú fotku nezväčší", async () => {
    const meta = await sharp((await normalizePhoto(await noisyPhoto(800, 600))).body).metadata();
    expect([meta.width, meta.height]).toEqual([800, 600]);
  });
});

describe("makeThumbnail a makePoster", () => {
  it("normalizePhoto vráti aj náhľad z rovnakých pixelov (otočený)", async () => {
    const { thumb } = await normalizePhoto(await noisyPhoto(2000, 1500, undefined, 6));
    const meta = await sharp(thumb).metadata();
    expect(meta.format).toBe("webp");
    expect([meta.width, meta.height]).toEqual([THUMB_SIDE, Math.round((THUMB_SIDE * 2000) / 1500)]);
  });

  it("náhľad je WebP široký najviac 640 px", async () => {
    const meta = await sharp(await makeThumbnail(await noisyPhoto(2000, 1500))).metadata();
    expect(meta.format).toBe("webp");
    expect(meta.width).toBe(THUMB_SIDE);
    expect(meta.exif).toBeUndefined();
  });

  it("fotka na výšku má náhľad najviac 2× vyšší ako široký", async () => {
    const meta = await sharp(await makeThumbnail(await noisyPhoto(1000, 4000))).metadata();
    expect(meta.height).toBe(THUMB_SIDE * 2);
    expect(meta.width).toBe(320);
  });

  it("poster videa je WebP s dlhšou stranou 960 px", async () => {
    const meta = await sharp(await makePoster(await noisyPhoto(1920, 1080))).metadata();
    expect(meta.format).toBe("webp");
    expect(meta.width).toBe(POSTER_SIDE);
  });
});

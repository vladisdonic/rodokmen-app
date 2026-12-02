import "server-only";
import sharp, { type OutputInfo, type Sharp } from "sharp";
import { PHOTO_MAX_BYTES, PHOTO_MAX_SIDE, POSTER_SIDE, THUMB_SIDE } from "./media-limits";

/**
 * Strop vstupu: 4 MB PNG môže mať 16k × 16k px a dekódovaný by zabral ~1 GB pamäte funkcie.
 * 100 MP pokryje aj 48 MP fotky z mobilu, ktoré prehliadač nezmenšil. Väčší obrázok sharp odmietne.
 */
export const MAX_INPUT_PIXELS = 100_000_000;

// sharp bez `keepMetadata()` zahodí EXIF (aj GPS), XMP a IPTC; `rotate()` predtým uplatní orientáciu.
const decode = (input: Buffer) => sharp(input, { failOn: "error", limitInputPixels: MAX_INPUT_PIXELS }).rotate();

const fit = (side: number) => ({ width: side, height: side, fit: "inside" as const, withoutEnlargement: true });

type Raw = { data: Buffer; info: OutputInfo };
const fromRaw = ({ data, info }: Raw) => sharp(data, { raw: { width: info.width, height: info.height, channels: info.channels } });

/** Náhľad do mriežky ako WebP (len na zobrazenie, o tretinu menší ako JPEG). Na výšku až 2× vyšší. */
const thumbnail = (image: Sharp) =>
  image.resize({ width: THUMB_SIDE, height: THUMB_SIDE * 2, fit: "inside", withoutEnlargement: true }).webp({ quality: 72 }).toBuffer();

/**
 * Plná fotka na web ako JPEG (dobre sa sťahuje a posiela ďalej, WebP by sa v aplikáciách
 * často zobrazil ako nálepka) a k nej náhľad. Najviac 2000 px a ~600 KB – najprv znižuje
 * kvalitu, potom rozmer. Originál sa dekóduje raz, každý rozmer sa zmenší raz.
 */
export async function normalizePhoto(input: Buffer) {
  // Zmenšiť hneď pri dekódovaní (JPEG/WebP shrink-on-load): v pamäti je najviac 2000 px, nie originál.
  const pixels: Raw = await decode(input).resize(fit(PHOTO_MAX_SIDE)).raw().toBuffer({ resolveWithObject: true });
  let body: Buffer = input;
  sizes: for (const side of [PHOTO_MAX_SIDE, 1800, 1600, 1400, 1200, 1000, 800]) {
    const resized: Raw = side >= PHOTO_MAX_SIDE ? pixels : await fromRaw(pixels).resize(fit(side)).raw().toBuffer({ resolveWithObject: true });
    for (const quality of [84, 78, 72]) {
      body = await fromRaw(resized).jpeg({ quality, mozjpeg: true }).toBuffer();
      if (body.length <= PHOTO_MAX_BYTES) break sizes;
    }
  }
  return { body, thumb: await thumbnail(fromRaw(pixels)) };
}

/** Náhľad k staršej fotke (route ho vyrobí pri prvom čítaní). */
export const makeThumbnail = (input: Buffer) => thumbnail(decode(input));

/** Poster videa zo snímky z prehliadača – náhľad v mriežke aj obrázok pred spustením. */
export async function makePoster(input: Buffer) {
  return decode(input)
    .resize({ width: POSTER_SIDE, height: POSTER_SIDE, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 76 })
    .toBuffer();
}

export const THUMB_TYPE = "image/webp";
export const thumbKey = (id: string) => `thumbs/${id}.webp`;

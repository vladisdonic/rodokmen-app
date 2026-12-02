import { PHOTO_MAX_SIDE, allowedType } from "./media-limits";

const isHeic = (file: File) => ["image/heic", "image/heif"].includes(allowedType("photo", file) ?? "");

/** Obrázok ako bitmapa so správnou orientáciou. HEIC dekóduje Safari sám, inde WASM (načíta sa len vtedy). */
async function decode(file: File): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch (error) {
    if (!isHeic(file)) throw error;
    const { heicTo } = await import("heic-to/next");
    return heicTo({ blob: file, type: "bitmap", options: { imageOrientation: "from-image" } });
  }
}

/** Zmenší obrázok či snímku videa na `maxSide` a zakóduje ako JPEG (canvas zahodí metadáta). */
export function canvasJpeg(source: CanvasImageSource, width: number, height: number, maxSide: number, quality: number) {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  canvas.getContext("2d")!.drawImage(source, 0, 0, canvas.width, canvas.height);
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
}

/**
 * Fotka z mobilu má aj 12 MB, server action berie najviac 4 MB. Pred odoslaním ju zmenšíme
 * v prehliadači na 2000 px JPEG (canvas zahodí EXIF vrátane GPS); server ju potom normalizuje
 * cez sharp. Malú fotku, ktorá by sa zmenšením len zväčšila, pošle bez zmeny. Ak prehliadač
 * obrázok nevie dekódovať, vráti originál – veľkosť a formát potom posúdi volajúci a server.
 */
export async function shrinkImage(file: File, maxSide = PHOTO_MAX_SIDE, quality = 0.88): Promise<File> {
  try {
    const bitmap = await decode(file);
    const fits = Math.max(bitmap.width, bitmap.height) <= maxSide;
    const blob = await canvasJpeg(bitmap, bitmap.width, bitmap.height, maxSide, quality);
    bitmap.close();
    if (!blob) return file;
    if (fits && !isHeic(file) && blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" });
  } catch {
    return file;
  }
}

/**
 * Formáty a limity nahrávania na jednom mieste – kontroluje ich prehliadač pred odoslaním
 * aj server (server action / podpis uploadu), hlášky sú rovnaké.
 */
export const MB = 1024 * 1024;

export const LIMITS = {
  /** Originál fotky pred zmenšením v prehliadači (mobil má 3–12 MB, panoráma aj 20 MB). */
  photoOriginal: 25 * MB,
  /** Video ide priamo do úložiska, cez funkciu nie. ~8 min 1080p z iPhonu, digitalizovaná VHS. */
  video: 500 * MB,
  /** Dokument a zmenšená fotka idú cez server action; Vercel berie najviac 4,5 MB na požiadavku. */
  actionFile: 4 * MB,
} as const;

/** Plná fotka na webe: dlhšia strana a strop, ku ktorému server znižuje kvalitu (potom rozmer). */
export const PHOTO_MAX_SIDE = 2000;
export const PHOTO_MAX_BYTES = 600 * 1024;
/** Náhľad v mriežke – dlhšia strana; mriežka má najviac ~320 CSS px, s retinou ~640. */
export const THUMB_SIDE = 640;
/** Poster videa (náhľad v mriežke aj obrázok pred spustením v lightboxe). */
export const POSTER_SIDE = 960;

export type UploadKind = "photo" | "video" | "document";

const PHOTO_TYPES: Record<string, string[]> = {
  "image/jpeg": ["jpg", "jpeg"],
  "image/png": ["png"],
  "image/webp": ["webp"],
  "image/heic": ["heic"],
  "image/heif": ["heif"],
  "image/gif": ["gif"],
};

const VIDEO_TYPES: Record<string, string[]> = {
  "video/mp4": ["mp4", "m4v"],
  "video/quicktime": ["mov"],
  "video/webm": ["webm"],
};

const DOCUMENT_TYPES: Record<string, string[]> = {
  "application/pdf": ["pdf"],
  ...Object.fromEntries(["image/jpeg", "image/png", "image/webp", "image/heic"].map((type) => [type, PHOTO_TYPES[type]])),
};

const TYPES: Record<UploadKind, Record<string, string[]>> = { photo: PHOTO_TYPES, video: VIDEO_TYPES, document: DOCUMENT_TYPES };

/** Názvy formátov do hlášok a nápovedy (HEIF je pre ľudí tiež HEIC). */
export const FORMAT_NAMES: Record<UploadKind, string> = {
  photo: "JPEG, PNG, WebP, HEIC, GIF",
  video: "MP4, MOV, WebM",
  document: "PDF, JPEG, PNG, WebP, HEIC",
};

const ALIASES: Record<string, string> = { "image/jpg": "image/jpeg", "image/pjpeg": "image/jpeg", "video/x-m4v": "video/mp4" };

/** Hodnota pre `accept` na `<input type="file">` (MIME aj prípony – Windows HEIC/MOV často bez MIME). */
export function acceptFor(kinds: UploadKind[]) {
  const values = kinds.flatMap((kind) => Object.entries(TYPES[kind]).flatMap(([type, exts]) => [type, ...exts.map((ext) => `.${ext}`)]));
  return [...new Set(values)].join(",");
}

const extension = (name: string) => name.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] ?? "";

/**
 * MIME typ súboru, ak je pre daný druh povolený. Prehliadač niekedy pošle prázdny alebo
 * všeobecný typ (HEIC, MOV na Windows) – vtedy rozhodne prípona.
 */
export function allowedType(kind: UploadKind, file: { name: string; type: string }): string | null {
  const allowed = TYPES[kind];
  const type = ALIASES[file.type.toLowerCase()] ?? file.type.toLowerCase();
  if (type in allowed) return type;
  if (type && type !== "application/octet-stream") return null;
  const ext = extension(file.name);
  return Object.entries(allowed).find(([, exts]) => exts.includes(ext))?.[0] ?? null;
}

export const formatMB = (bytes: number) => `${Math.round(bytes / MB)} MB`;

const TYPE_ERRORS: Record<UploadKind, string> = {
  photo: `Fotka môže byť ${FORMAT_NAMES.photo}.`,
  video: `Video môže byť ${FORMAT_NAMES.video}.`,
  document: `Dokument môže byť ${FORMAT_NAMES.document}.`,
};

const SIZE_ERRORS: Record<UploadKind, (limit: number) => string> = {
  photo: (limit) => `Fotka je väčšia ako ${formatMB(limit)}.`,
  video: (limit) => `Video je väčšie ako ${formatMB(limit)}. Skráťte ho alebo exportujte v nižšej kvalite.`,
  document: (limit) => `Dokument je väčší ako ${formatMB(limit)}.`,
};

/** Predvolený limit originálu: obrázok (aj sken dokumentu) sa pred odoslaním zmenší, PDF nie. */
function defaultLimit(kind: UploadKind, type: string) {
  if (kind === "video") return LIMITS.video;
  if (kind === "document" && type === "application/pdf") return LIMITS.actionFile;
  return LIMITS.photoOriginal;
}

export type Validation = { ok: true; type: string } | { ok: false; error: string };

/**
 * Overí typ a veľkosť. `maxBytes` prepíše predvolený limit originálu – server kontroluje už
 * zmenšený súbor proti limitu server action.
 */
export function validateUpload(kind: UploadKind, file: { name: string; type: string; size: number }, maxBytes?: number): Validation {
  if (!Number.isFinite(file.size) || file.size <= 0) return { ok: false, error: "Súbor je prázdny." };
  const type = allowedType(kind, file);
  if (!type) return { ok: false, error: TYPE_ERRORS[kind] };
  const limit = maxBytes ?? defaultLimit(kind, type);
  if (file.size > limit) return { ok: false, error: SIZE_ERRORS[kind](limit) };
  return { ok: true, type };
}

export type FileCheck = { ok: true; type: string; kind: UploadKind } | { ok: false; error: string };

/**
 * Kontrola v prehliadači pri výbere súborov: druh určí prvý z `kinds`, ktorému typ/prípona
 * zodpovedá (fotka alebo video v jednom výbere), potom typ a veľkosť originálu.
 */
export function validateFile(kinds: UploadKind[], file: { name: string; type: string; size: number }): FileCheck {
  const kind = kinds.find((candidate) => allowedType(candidate, file));
  if (!kind) {
    const error = kinds.length === 1 ? TYPE_ERRORS[kinds[0]] : `Nahrať sa dajú ${kinds.map((item) => `${KIND_PLURAL[item]} (${FORMAT_NAMES[item]})`).join(" a ")}.`;
    return { ok: false, error };
  }
  const checked = validateUpload(kind, file);
  return checked.ok ? { ...checked, kind } : checked;
}

const KIND_PLURAL: Record<UploadKind, string> = { photo: "fotky", video: "videá", document: "dokumenty" };

/** Prípona uloženého videa podľa MIME (kľúč v buckete). */
export function videoExtension(type: string) {
  return VIDEO_TYPES[type]?.[0] ?? null;
}

/** Kde vziať snímku na poster: kúsok za začiatkom (prvá snímka býva čierna), pri krátkom videu skôr. */
export function posterTime(duration: number) {
  if (!Number.isFinite(duration) || duration <= 0) return 0;
  return Math.min(1, duration / 10);
}

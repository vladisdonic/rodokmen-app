import { isSafeHref } from "./safe-href";

/** Fotky, videá a dokumenty tak, ako idú na klienta (osoby ako legacy_id). */
export type MediaKind = "photo" | "document" | "video";

export type DocType = "birth" | "marriage" | "death" | "letter" | "other";

export const DOC_TYPES: { id: DocType; label: string; plural: string }[] = [
  { id: "birth", label: "Krstný záznam", plural: "Krstné záznamy" },
  { id: "marriage", label: "Sobášny záznam", plural: "Sobášne záznamy" },
  { id: "death", label: "Úmrtný záznam", plural: "Úmrtné záznamy" },
  { id: "letter", label: "List a pamiatka", plural: "Listy a pamiatky" },
  { id: "other", label: "Iný dokument", plural: "Iné" },
];

export function docTypeLabel(type: DocType | null) {
  return DOC_TYPES.find((item) => item.id === type)?.label ?? "Dokument";
}

export type MediaItem = {
  id: string;
  kind: MediaKind;
  title: string;
  folder: string | null;
  year: number | null;
  place: string | null;
  source: string | null;
  docType: DocType | null;
  transcript: string | null;
  contentType: string | null;
  /** Uložený náhľad (fotka) alebo poster (video); fotke sa náhľad vyrobí aj dodatočne. */
  hasThumb: boolean;
  people: number[];
  fromDrive: boolean;
  createdAt: string;
};

export const isImage = (item: Pick<MediaItem, "contentType">) => (item.contentType ?? "").startsWith("image/");

/** Má čo ukázať v mriežke: fotka vždy (náhľad sa vyrobí), video len s posterom. */
export const hasPreview = (item: Pick<MediaItem, "kind" | "contentType" | "hasThumb">) =>
  item.kind === "video" ? item.hasThumb : isImage(item);

export const mediaUrl = (id: string, variant?: "thumb" | "download") =>
  variant === "thumb" ? `/api/media/${id}?v=thumb` : variant === "download" ? `/api/media/${id}?download=1` : `/api/media/${id}`;

/** Ilustračný obrázok ide na začiatok, ostatné fotky si zachovajú poradie. */
export function portraitFirst(photoIds: string[], portraitId: string | null) {
  if (!portraitId || !photoIds.includes(portraitId)) return photoIds;
  return [portraitId, ...photoIds.filter((id) => id !== portraitId)];
}

/** „Ján_Novák_otec“ → „Ján Novák otec“; bez priečinka „Ostatné“. */
export function albumName(folder: string | null) {
  return folder ? folder.replace(/_/g, " ") : "Ostatné";
}

/** Zdroj, ktorý je celý jeden http(s) odkaz, sa zobrazí ako odkaz; iný text ostáva textom. */
export function sourceLink(source: string): string | null {
  const value = source.trim();
  return isSafeHref(value) && /^https?:\/\/\S+$/i.test(value) ? value : null;
}

const EDITABLE_DETAILS = ["title", "year", "place", "source"] as const;

/** Z formulára úpravy ostanú len polia, ktoré sa oproti otvoreniu zmenili – neprepíšeme tak cudziu súbežnú zmenu. */
export function changedDetails(initial: Record<(typeof EDITABLE_DETAILS)[number], string>, formData: FormData) {
  const changed = new FormData();
  for (const key of EDITABLE_DETAILS) {
    const value = formData.get(key);
    if (typeof value === "string" && value.trim() !== initial[key].trim()) changed.set(key, value);
  }
  return changed;
}

export const MEDIA_NOUN: Record<MediaKind, { details: string; source: string }> = {
  photo: { details: "Údaje fotografie", source: "Zdroj fotografie" },
  video: { details: "Údaje videa", source: "Zdroj videa" },
  document: { details: "Údaje dokumentu", source: "Zdroj dokumentu" },
};

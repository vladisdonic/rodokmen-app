/**
 * Dátumy sú v DB text: „21. 11. 1966“, „09.08.1975“, „1935“, „zomrel“ alebo prázdne.
 * Niektoré prišli z Excelu ako sériové čísla (základ 1899-12-30), tie tiež spoznáme.
 */
export type DateInfo =
  | { kind: "date"; day: number; month: number; year: number }
  | { kind: "year"; year: number }
  | { kind: "unknown" };

const EXCEL_EPOCH = Date.UTC(1899, 11, 30);
const DAY_MS = 86_400_000;

export function fromExcelSerial(serial: number): DateInfo {
  const date = new Date(EXCEL_EPOCH + serial * DAY_MS);
  return { kind: "date", day: date.getUTCDate(), month: date.getUTCMonth() + 1, year: date.getUTCFullYear() };
}

/** Rok 1000–2100 berieme ako rok, iné 4–5 ciferné číslo ako sériové číslo z Excelu. */
export function isExcelSerial(value: string) {
  if (!/^\d{4,5}$/.test(value)) return false;
  const number = Number(value);
  return value.length === 5 || number > 2100;
}

export function parseDateText(text: string | null | undefined): DateInfo | null {
  const value = text?.trim() ?? "";
  if (value === "") return null;

  const full = value.match(/^(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})$/);
  if (full) {
    const [, day, month, year] = full.map(Number);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) return { kind: "date", day, month, year };
  }
  if (isExcelSerial(value)) return fromExcelSerial(Number(value));
  if (/^\d{4}$/.test(value)) return { kind: "year", year: Number(value) };

  const year = value.match(/\b(1[0-9]{3}|20[0-9]{2})\b/);
  if (year) return { kind: "year", year: Number(year[1]) };
  return { kind: "unknown" };
}

export function formatDate(info: DateInfo | null): string {
  if (!info) return "";
  if (info.kind === "date") return `${info.day}. ${info.month}. ${info.year}`;
  if (info.kind === "year") return String(info.year);
  return "";
}

/** Normalizovaný zápis do DB a na obrazovku, „zomrel“ a iný text ostáva bez zmeny. */
export function normalizeDateText(text: string | null | undefined): string | null {
  const info = parseDateText(text);
  if (!info) return null;
  return info.kind === "unknown" ? (text?.trim() ?? null) : formatDate(info);
}

export function yearOf(text: string | null | undefined): number | null {
  const info = parseDateText(text);
  return info && info.kind !== "unknown" ? info.year : null;
}

/** Celé roky medzi dvoma dátumami, ak sa dajú určiť. */
export function yearsBetween(from: DateInfo | null, to: DateInfo | null): number | null {
  if (!from || !to || from.kind === "unknown" || to.kind === "unknown") return null;
  let years = to.year - from.year;
  // Pri neúplnom dátume nevieme, či už mal narodeniny – ostane rozdiel rokov.
  if (from.kind === "date" && to.kind === "date") {
    if (to.month < from.month || (to.month === from.month && to.day < from.day)) years -= 1;
  }
  return years >= 0 ? years : null;
}

export function pluralYears(count: number) {
  if (count === 1) return "1 rok";
  if (count >= 2 && count <= 4) return `${count} roky`;
  return `${count} rokov`;
}

const TIMESTAMP = new Intl.DateTimeFormat("sk-SK", { timeZone: "Europe/Bratislava", day: "numeric", month: "numeric", year: "numeric" });
const TIMESTAMP_WITH_TIME = new Intl.DateTimeFormat("sk-SK", {
  timeZone: "Europe/Bratislava",
  day: "numeric",
  month: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

/** Čas úpravy v slovenskom formáte („4. 11. 2026“), vždy v našom pásme, aj na serveri v UTC. */
export function formatTimestamp(iso: string, withTime = false) {
  return (withTime ? TIMESTAMP_WITH_TIME : TIMESTAMP).format(new Date(iso));
}

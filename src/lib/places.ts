import { normalize } from "./text";

/**
 * Statická tabuľka miest z rodokmeňa (názov → súradnice). Neisté miesta („južné Poľsko“,
 * „okres Trebišov (približne)“, „Hraň (Seč. Polianka?)“) majú `fuzzy` – na mape prerušovaný krúžok.
 */
export type Place = { name: string; lat: number; lon: number; fuzzy?: boolean };

const PLACES: (Place & { aliases?: string[] })[] = [
  { name: "Košice", lat: 48.7164, lon: 21.2611, aliases: ["kosice - saca", "saca", "barca"] },
  { name: "Trebišov", lat: 48.6286, lon: 21.7194 },
  { name: "Michalovce", lat: 48.7547, lon: 21.9195 },
  { name: "Dúbravka", lat: 48.7745, lon: 22.0617 },
  { name: "Vinné", lat: 48.809, lon: 21.968 },
  { name: "Krčava", lat: 48.577, lon: 22.165 },
  { name: "Hraň", lat: 48.513, lon: 21.787 },
  { name: "Bratislava", lat: 48.1486, lon: 17.1077 },
  { name: "Trnava", lat: 48.3774, lon: 17.5872 },
  { name: "Zlaté Moravce", lat: 48.385, lon: 18.397 },
  { name: "Ružomberok", lat: 49.075, lon: 19.303, aliases: ["vah"] },
  { name: "Levoča", lat: 49.0217, lon: 20.588 },
  { name: "Helcmanovce", lat: 48.838, lon: 20.857 },
  { name: "Mostkovice", lat: 49.4743, lon: 17.0521 },
  { name: "Stichovice", lat: 49.437, lon: 17.072 },
  { name: "Ostrava", lat: 49.8209, lon: 18.2625 },
  { name: "južné Poľsko", lat: 49.75, lon: 20.25, fuzzy: true, aliases: ["polsko", "z polska"] },
];

/** Popisy krajín na mapovom podklade. */
export const REGIONS = [
  { name: "Morava", lat: 49.62, lon: 17.15 },
  { name: "Poľsko", lat: 50.02, lon: 19.9 },
  { name: "Slovensko", lat: 48.62, lon: 19.25 },
  { name: "Maďarsko", lat: 47.95, lon: 20.6 },
];

const index = new Map<string, Place>();
for (const place of PLACES) {
  index.set(normalize(place.name), place);
  for (const alias of place.aliases ?? []) index.set(normalize(alias), place);
}

/** Nájde miesto podľa textu z hárku; neistý zápis (?, približne, okres) je `fuzzy`. */
export function findPlace(text: string | null | undefined): Place | null {
  if (!text?.trim()) return null;
  const value = normalize(text);
  const uncertain = /\?|priblizne|^okres/.test(value);
  const head = value.split(/[,(]/)[0].replace(/^okres\s+/, "").replace(/\s+-\s+.*$/, "").trim();
  const found =
    index.get(value) ??
    index.get(head) ??
    [...index.entries()].find(([key]) => value.includes(key))?.[1] ??
    null;
  if (!found) return null;
  return uncertain || found.fuzzy ? { ...found, fuzzy: true } : found;
}

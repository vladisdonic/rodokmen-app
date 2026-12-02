import { normalize } from "./text";

export type SearchItem = {
  id: number;
  name: string;
  meta: string;
  /** Normalizované meno, miesta a roky spojené medzerou. */
  terms: string;
};

/** Ako dobre slovo z dotazu sedí na meno: celé slovo > začiatok slova > len niekde v texte. */
function nameScore(words: string[], token: string) {
  if (words.includes(token)) return 2;
  if (words.some((word) => word.startsWith(token))) return 1;
  return 0;
}

/**
 * Položky, ktoré obsahujú všetky slová dotazu, najlepšie zhody s menom prvé.
 * Bez radenia by „Marián“ našlo najprv všetkých Novákov a Marián by sa za limit nezmestil.
 */
export function matchItems(
  items: SearchItem[],
  query: string,
  limit: number,
  haystack: (item: SearchItem) => string = (item) => item.terms,
) {
  const tokens = normalize(query).split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [];
  return items
    .filter((item) => tokens.every((token) => haystack(item).includes(token)))
    .map((item, order) => {
      const words = normalize(item.name).split(/\s+/);
      return { item, order, score: tokens.reduce((sum, token) => sum + nameScore(words, token), 0) };
    })
    .sort((left, right) => right.score - left.score || left.order - right.order)
    .slice(0, limit)
    .map(({ item }) => item);
}

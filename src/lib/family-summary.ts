import { yearOf } from "./dates";
import { childrenOf, type FamilyIndex } from "./family";
import { plural } from "./text";

/** „8 generácií, 146 hviezd“ a „od sobáša v Stichoviciach 1867 po rok 2026“. */
export function familySummary(index: FamilyIndex) {
  const depth = new Map<number, number>();
  const longestLine = (id: number): number => {
    const known = depth.get(id);
    if (known !== undefined) return known;
    depth.set(id, 1);
    const value = 1 + Math.max(0, ...childrenOf(index, id).map(longestLine));
    depth.set(id, value);
    return value;
  };
  const generations = Math.max(0, ...index.graph.people.map((person) => longestLine(person.id)));

  const wedding = index.graph.partnerships
    .map((partnership) => ({ year: yearOf(partnership.weddingText), place: partnership.weddingPlace }))
    .filter((item): item is { year: number; place: string | null } => item.year !== null)
    .sort((left, right) => left.year - right.year)[0];
  const thisYear = new Date().getFullYear();

  let since = "";
  if (wedding) since = wedding.place ? `od sobáša v ${wedding.place} ${wedding.year}` : `od sobáša v roku ${wedding.year}`;
  else {
    const firstBirth = Math.min(...index.graph.people.map((person) => yearOf(person.birthText) ?? Infinity));
    if (Number.isFinite(firstBirth)) since = `od roku ${firstBirth}`;
  }

  return {
    title: `${plural(generations, "generácia", "generácie", "generácií")}, ${plural(index.graph.people.length, "hviezda", "hviezdy", "hviezd")}`,
    subtitle: since ? `${since} po rok ${thisYear}` : "",
  };
}

export function generationsHint(count: number) {
  if (count === 1) return "Ďalšia generácia predkov sa objaví pri oddialení";
  if (count >= 2 && count <= 4) return `Ďalšie ${count} generácie predkov sa objavia pri oddialení`;
  return `Ďalších ${count} generácií predkov sa objaví pri oddialení`;
}

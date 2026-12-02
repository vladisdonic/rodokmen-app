import { childrenOf, parentsOf, partnersOf, type FamilyIndex } from "./family";
import { displayName } from "./people";
import { normalize, plural } from "./text";

export const DELETE_REASONS = [
  { id: "wrong", label: "Pridaná omylom" },
  { id: "duplicate", label: "Je tu dvakrát (duplicita)" },
  { id: "other", label: "Iný dôvod" },
] as const;

export type DeleteReason = (typeof DELETE_REASONS)[number]["id"];

/** Potvrdenie zmazania: celé meno osoby, bez ohľadu na veľkosť písmen, diakritiku a medzery navyše. */
export function confirmsName(typed: string, name: string) {
  const clean = (value: string) => normalize(value).replace(/\s+/g, " ");
  return clean(typed) !== "" && clean(typed) === clean(name);
}

const names = (index: FamilyIndex, ids: number[]) => ids.map((id) => displayName(index.byId.get(id)!)).join(", ");

/**
 * Čoho sa zmazanie dotkne – vety do potvrdzovacieho dialógu. Nič z toho sa fyzicky nemaže,
 * väzby sa len prestanú zobrazovať, kým osobu niekto neobnoví v histórii.
 */
export function deletionImpact(index: FamilyIndex, id: number, extra: { photos: number; hasStory: boolean }): string[] {
  const person = index.byId.get(id)!;
  const lines: string[] = [];
  const children = childrenOf(index, id);
  if (children.length > 0) {
    const role = person.gender === "Ž" ? "matku" : person.gender === "M" ? "otca" : "rodiča";
    lines.push(`${plural(children.length, "dieťa", "deti", "detí")} (${names(index, children)}) ${children.length >= 2 && children.length <= 4 ? "stratia" : "stratí"} ${role}.`);
  }
  for (const { id: partnerId, partnership } of partnersOf(index, id)) {
    const what = partnership.kind === "partner" ? "Partnerstvo" : "Manželstvo";
    lines.push(`${what} s osobou ${displayName(index.byId.get(partnerId)!)} sa prestane zobrazovať.`);
  }
  const parents = parentsOf(index, id);
  if (parents.length > 0) lines.push(`Zmizne zo zoznamu detí: ${names(index, parents)}.`);
  if (extra.photos > 0) lines.push(`Na ${plural(extra.photos, "fotke", "fotkách", "fotkách")} už nebude ${person.gender === "Ž" ? "označená" : "označený"} – fotky ostanú.`);
  if (extra.hasStory) lines.push("Príbeh osoby sa skryje spolu s ňou.");
  return lines;
}

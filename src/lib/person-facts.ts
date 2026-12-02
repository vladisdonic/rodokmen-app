import { formatDate, parseDateText, pluralYears, yearsBetween } from "./dates";
import { partnersOf, type FamilyIndex, type Person } from "./family";
import { displayName, firstName, maidenName, type LifeStatus } from "./people";
import { plural } from "./text";

export type Fact = { label: string; value: string; missing?: boolean };

export const photosLabel = (count: number) => plural(count, "fotka", "fotky", "fotiek");

export const videosLabel = (count: number) => plural(count, "video", "videá", "videí");

/** „12 fotiek · 2 videá“; videá len ak nejaké sú. */
export function mediaCountLabel(photos: number, videos: number) {
  return videos > 0 ? `${photosLabel(photos)} · ${videosLabel(videos)}` : photosLabel(photos);
}

export const documentsLabel = (count: number) => plural(count, "dokument", "dokumenty", "dokumentov");

export function dateAndPlace(text: string | null, place: string | null) {
  const date = formatDate(parseDateText(text)) || (text?.trim() ?? "");
  return [date, place].filter(Boolean).join(", ");
}

/** „dožil sa 85 rokov“ alebo vek žijúcej osoby. */
export function ageLine(person: Person, status: LifeStatus) {
  const birth = parseDateText(person.birthText);
  if (status === "deceased") {
    const years = yearsBetween(birth, parseDateText(person.deathText));
    return years === null ? "" : `${person.gender === "Ž" ? "dožila" : "dožil"} sa ${pluralYears(years)}`;
  }
  if (status === "alive" && birth && birth.kind !== "unknown") {
    const today = new Date();
    const years = yearsBetween(birth, { kind: "date", day: today.getDate(), month: today.getMonth() + 1, year: today.getFullYear() });
    return years === null ? "" : pluralYears(years);
  }
  return "";
}

/** Narodenie, úmrtie, partneri a sobáše – spoločné pre panel v súhvezdí a detail osoby. */
export function personFacts(person: Person, index: FamilyIndex, status: LifeStatus): Fact[] {
  const female = person.gender === "Ž";
  const hasDeathDate = Boolean(person.deathText?.match(/\d/));
  const facts: Fact[] = [
    {
      label: female ? "Narodená" : "Narodený",
      value: dateAndPlace(person.birthText, person.birthPlace) || "doplniť",
      missing: !person.birthText && !person.birthPlace,
    },
  ];
  if (status === "deceased") {
    facts.push({
      label: female ? "Zomrela" : "Zomrel",
      value: dateAndPlace(hasDeathDate ? person.deathText : null, person.deathPlace) || "doplniť",
      missing: !hasDeathDate && !person.deathPlace,
    });
  }
  for (const { id, partnership } of partnersOf(index, person.id)) {
    const partner = index.byId.get(id)!;
    const word =
      partnership.kind === "partner"
        ? partner.gender === "Ž" ? "Partnerka" : "Partner"
        : partner.gender === "Ž" ? "Manželka" : "Manžel";
    // „Jana, rod. Hudáková“ – pri rodnom priezvisku stačí krstné meno.
    const maiden = maidenName(partner);
    facts.push({ label: word, value: maiden ? `${firstName(partner)}, rod. ${maiden}` : displayName(partner) });
    if (partnership.kind === "marriage") {
      const wedding = dateAndPlace(partnership.weddingText, partnership.weddingPlace);
      facts.push({ label: "Sobáš", value: wedding || "doplniť", missing: !wedding });
    }
  }
  return facts;
}

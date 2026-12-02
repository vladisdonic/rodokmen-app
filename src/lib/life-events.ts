import { parseDateText } from "./dates";
import { childrenOf, partnersOf, type FamilyIndex } from "./family";
import { displayName, firstName, needsName } from "./people";

export type LifeEvent = {
  year: number | null;
  kind: "birth" | "wedding" | "child" | "death";
  what: string;
  place: string;
  /** Narodenie osoby z pohľadu (zlatý bod na osi). */
  isViewer?: boolean;
};

function dayMonth(text: string | null) {
  const info = parseDateText(text);
  return info?.kind === "date" ? `${info.day}. ${info.month}.` : "";
}

const yearOfText = (text: string | null) => {
  const info = parseDateText(text);
  return info && info.kind !== "unknown" ? info.year : null;
};

/** Životná cesta: narodenie, sobáše, deti, úmrtie – zoradené podľa roku, bez roku na konci. */
export function lifeEvents(index: FamilyIndex, personId: number, viewerId: number, burialPlace: string | null): LifeEvent[] {
  const person = index.byId.get(personId);
  if (!person) return [];
  const female = person.gender === "Ž";
  const join = (...parts: string[]) => parts.filter(Boolean).join(", ");
  const events: LifeEvent[] = [];

  if (person.birthText || person.birthPlace) {
    events.push({
      year: yearOfText(person.birthText),
      kind: "birth",
      what: female ? "Narodila sa" : "Narodil sa",
      place: join(person.birthPlace ?? "", dayMonth(person.birthText)),
    });
  }

  for (const { id, partnership } of partnersOf(index, personId)) {
    if (partnership.kind !== "marriage") continue;
    const partner = index.byId.get(id)!;
    const name = needsName(partner) ? displayName(partner) : `${partner.givenName} ${partner.birthSurname ?? partner.surname}`.trim();
    events.push({
      year: yearOfText(partnership.weddingText),
      kind: "wedding",
      // Bez skloňovania mien – inštrumentál („s Jelou“) sa z mena spoľahlivo neodvodí.
      what: `Sobáš: ${name}`,
      place: [dayMonth(partnership.weddingText), partnership.weddingPlace ?? "miesto doplniť"].filter(Boolean).join(" · "),
    });
  }

  for (const childId of childrenOf(index, personId)) {
    const child = index.byId.get(childId)!;
    const word = child.gender === "Ž" ? "Narodila sa dcéra" : child.gender === "M" ? "Narodil sa syn" : "Narodilo sa dieťa";
    events.push({
      year: yearOfText(child.birthText),
      kind: "child",
      what: `${word} ${firstName(child)}`,
      place: child.birthPlace ?? "",
      isViewer: childId === viewerId,
    });
  }

  if (person.deathText?.trim() || person.deathPlace) {
    const buried = burialPlace
      ? burialPlace === person.deathPlace
        ? `pochovan${female ? "á" : "ý"} tamtiež`
        : `pochovan${female ? "á" : "ý"} ${burialPlace}`
      : "";
    events.push({
      year: yearOfText(person.deathText),
      kind: "death",
      what: female ? "Zomrela" : "Zomrel",
      place: [join(person.deathPlace ?? "", dayMonth(person.deathText)), buried].filter(Boolean).join(" · "),
    });
  }

  const order: Record<LifeEvent["kind"], number> = { birth: 0, wedding: 1, child: 2, death: 3 };
  return events.sort((left, right) => {
    if (left.kind === "birth" || right.kind === "death") return left.kind === right.kind ? 0 : -1;
    if (right.kind === "birth" || left.kind === "death") return 1;
    return (left.year ?? 9999) - (right.year ?? 9999) || order[left.kind] - order[right.kind];
  });
}

import { parseDateText } from "./dates";
import type { FamilyIndex } from "./family";
import type { DocType } from "./media";
import { displayName, firstName, lifeStatuses, needsName } from "./people";

export type ArchiveHint = {
  key: string;
  title: string;
  why: string;
  personIds: number[];
  docType: DocType;
};

const NOTE_FLAG = /(doplniť|overiť)/i;

function snippet(text: string, max = 110) {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

/**
 * „Čo ešte hľadať v archívoch“ z chýbajúcich údajov: chýbajúce úmrtie, sobáš bez dátumu,
 * zástupné osoby bez mena a poznámky s „doplniť“ / „overiť“. Starší ľudia prví (tam pomôžu matriky).
 */
export function archiveHints(index: FamilyIndex, notes: Map<number, string>): ArchiveHint[] {
  const statuses = lifeStatuses(index);
  const hints: (ArchiveHint & { sort: number })[] = [];
  const year = (text: string | null) => {
    const info = parseDateText(text);
    return info && info.kind !== "unknown" ? info.year : null;
  };

  for (const person of index.graph.people) {
    const sort = year(person.birthText) ?? 9999;
    const name = displayName(person);

    if (needsName(person)) {
      hints.push({
        key: `name-${person.id}`,
        title: `Meno: ${name}`,
        why: "Zástupný záznam bez mena, prvý krok k ďalšej vetve.",
        personIds: [person.id],
        docType: "birth",
        sort,
      });
      continue;
    }

    const deathInfo = parseDateText(person.deathText);
    if (statuses.get(person.id) === "deceased" && (!deathInfo || deathInfo.kind === "unknown")) {
      hints.push({
        key: `death-${person.id}`,
        title: `Úmrtný záznam: ${name}`,
        why: person.deathPlace ? `Chýba dátum úmrtia, vieme len miesto (${person.deathPlace}).` : "Chýba dátum úmrtia.",
        personIds: [person.id],
        docType: "death",
        sort,
      });
    }

    const note = notes.get(person.id);
    if (note && NOTE_FLAG.test(note)) {
      hints.push({
        key: `note-${person.id}`,
        title: `Overiť: ${name}`,
        why: `V poznámke: „${snippet(note)}“`,
        personIds: [person.id],
        docType: "other",
        sort,
      });
    }
  }

  for (const partnership of index.graph.partnerships) {
    if (partnership.kind !== "marriage" || parseDateText(partnership.weddingText)) continue;
    const a = index.byId.get(partnership.a);
    const b = index.byId.get(partnership.b);
    if (!a || !b || needsName(a) || needsName(b)) continue;
    hints.push({
      key: `wedding-${partnership.id}`,
      // Spoločné priezvisko podľa muža („Nataša a Ján Kováč“), nie ženský tvar.
      title: `Sobáš: ${firstName(a)} a ${firstName(b)} ${[a, b].find((person) => person.gender === "M")?.surname || a.surname || b.surname}`.trim(),
      why: "Chýba dátum sobáša" + (partnership.weddingPlace ? ` (miesto: ${partnership.weddingPlace}).` : " aj miesto."),
      personIds: [partnership.a, partnership.b],
      docType: "marriage",
      sort: Math.min(year(a.birthText) ?? 9999, year(b.birthText) ?? 9999),
    });
  }

  hints.sort((left, right) => left.sort - right.sort);
  return hints.map((hint) => ({ key: hint.key, title: hint.title, why: hint.why, personIds: hint.personIds, docType: hint.docType }));
}

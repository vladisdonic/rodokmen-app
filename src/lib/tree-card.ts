import type { FamilyIndex } from "./family";
import { NO_RELATION, relationship, relationshipToViewer } from "./kinship";
import { displayName, lifespan, needsName, type LifeStatus } from "./people";

export type TreeCardText = {
  unnamed: boolean;
  given: string;
  surname: string;
  role: string;
  years: string;
  /** Celý popis pre čítačky a `title` („Ján Novák, otec · vy, 1936 – 2022“). */
  label: string;
};

/**
 * Štyri riadky karty v strome: krstné meno, priezvisko, vzťah k osobe v strede a roky.
 * Osoba v strede ukazuje vzťah k pozerajúcemu („vy“, „váš otec“), pozerajúci mimo stredu
 * má k vzťahu pripojené „vy“.
 */
export function treeCardText(index: FamilyIndex, status: LifeStatus, viewerId: number, centerId: number, id: number): TreeCardText {
  const person = index.byId.get(id)!;
  const unnamed = needsName(person);
  let role: string;
  if (id === centerId) role = relationshipToViewer(viewerId, id, index);
  else {
    const toCenter = relationship(centerId, id, index);
    role = toCenter === NO_RELATION ? "" : toCenter;
    if (id === viewerId) role = role ? `${role} · vy` : "vy";
  }
  if (role === NO_RELATION) role = "";
  const years = unnamed ? "" : lifespan(person, status);
  return {
    unnamed,
    given: unnamed ? "doplniť meno" : person.givenName,
    surname: unnamed ? person.surname || displayName(person) : person.surname,
    role,
    years,
    label: [displayName(person), unnamed ? "doplniť meno" : "", role, years].filter(Boolean).join(", "),
  };
}

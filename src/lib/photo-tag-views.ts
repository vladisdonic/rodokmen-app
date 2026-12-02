import type { FamilyIndex } from "./family";
import { relationshipToViewer } from "./kinship";
import { displayName } from "./people";
import { readingOrder, type Box, type PhotoTag } from "./photo-tags";

/** Označenie pripravené na zobrazenie: meno, vzťah k prehliadajúcemu alebo „mimo rodokmeňa“, odkaz. */
export type TagView = PhotoTag & { name: string; detail: string; href: string | null };

/**
 * Označenia v poradí zľava doprava; osoby, ktoré už v rodokmeni nie sú, sa vynechajú. `relations`
 * zdieľa výpočet vzťahu medzi viacerými fotkami (osoba profilu je skoro na každej).
 */
export function tagViews(tags: PhotoTag[], index: FamilyIndex, viewerId: number, relations = new Map<number, string>()): TagView[] {
  return readingOrder(tags).flatMap((tag): TagView[] => {
    if (tag.kind === "guest") return [{ ...tag, name: tag.label, detail: "mimo rodokmeňa", href: null }];
    const person = index.byId.get(tag.personId);
    if (!person) return [];
    let detail = relations.get(tag.personId);
    if (detail === undefined) {
      detail = relationshipToViewer(viewerId, tag.personId, index);
      relations.set(tag.personId, detail);
    }
    return [{ ...tag, name: displayName(person), detail, href: `/osoba/${tag.personId}` }];
  });
}

/** Označenia s polohou na fotke. */
export const placedTags = (tags: TagView[]) => tags.filter((tag): tag is TagView & { box: Box } => tag.box !== null);

/** legacy_id osôb z rodokmeňa medzi označeniami. */
export const taggedPersonIds = (tags: TagView[]) => tags.flatMap((tag) => (tag.kind === "person" ? [tag.personId] : []));

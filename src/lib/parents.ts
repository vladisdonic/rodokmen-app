import { UserError } from "./errors";

export type ParentRow = { id: string; gender: string | null };

/** Súrodenec dostane tých istých rodičov; bez nich by v rode visel bez väzby. */
export function siblingParents(anchor: { father_id: string | null; mother_id: string | null }) {
  if (!anchor.father_id && !anchor.mother_id) {
    throw new UserError("Súrodenca spájajú spoloční rodičia – najprv pridajte otca alebo matku.", "needs-parent");
  }
  return {
    ...(anchor.father_id ? { father_id: anchor.father_id } : {}),
    ...(anchor.mother_id ? { mother_id: anchor.mother_id } : {}),
  };
}

/**
 * Kto je otec a kto matka nového dieťaťa. Pohlavie jedného rodiča stačí, druhý dostane opačnú
 * rolu; bez neho (alebo pri rovnakom pohlaví) radšej chyba, než ticho prepísať jedného rodiča.
 */
export function parentSlots(anchor: ParentRow, other: ParentRow | null) {
  const missing = new UserError("Doplňte pohlavie rodiča, aby sme vedeli, kto je otec a kto matka.");
  const role = (gender: string | null) => (gender === "Ž" ? "mother_id" : gender === "M" ? "father_id" : null);
  const opposite = (slot: "mother_id" | "father_id") => (slot === "mother_id" ? "father_id" : "mother_id");
  if (!other) {
    const slot = role(anchor.gender);
    if (!slot) throw missing;
    return { [slot]: anchor.id };
  }
  const anchorSlot = role(anchor.gender) ?? (role(other.gender) ? opposite(role(other.gender)!) : null);
  const otherSlot = role(other.gender) ?? (anchorSlot ? opposite(anchorSlot) : null);
  if (!anchorSlot || !otherSlot) throw missing;
  if (anchorSlot === otherSlot) throw new UserError("Oba rodičia majú rovnaké pohlavie – skontrolujte údaje rodičov.");
  return { [anchorSlot]: anchor.id, [otherSlot]: other.id };
}

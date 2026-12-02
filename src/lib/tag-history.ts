/** Pomocníci pre históriu zmien pri označeniach na fotkách. */

type Row = Record<string, unknown> | null;

const BOX_KEYS = ["x", "y", "w", "h"] as const;

/**
 * Čo sa stalo s polohou na fotke. Úprava v histórii nesie len zmenené stĺpce, takže pri presune
 * napr. len vo výške `x` v zázname vôbec nie je – rozhodujú stĺpce, ktoré tam sú.
 */
export function boxChange(before: Row, after: Row): "added" | "removed" | "moved" | null {
  const changed = BOX_KEYS.filter((key) => after !== null && key in after);
  if (changed.length === 0) return null;
  const had = changed.some((key) => before?.[key] != null);
  const has = changed.some((key) => after?.[key] != null);
  return !had ? "added" : !has ? "removed" : "moved";
}

/**
 * Poznámky ľudí mimo rodokmeňa podľa id označenia, z histórie (zoradenej od najnovšej). Úprava polohy
 * poznámku nenesie – meno sa doplní zo založenia či zmazania toho istého označenia.
 */
export function guestLabelsFromChanges(changes: { entity: string; entityId: string; before: Row; after: Row }[]) {
  const labels = new Map<string, string>();
  for (const change of changes) {
    if (change.entity !== "media_guest" || labels.has(change.entityId)) continue;
    const label = change.after?.label ?? change.before?.label;
    if (typeof label === "string") labels.set(change.entityId, label);
  }
  return labels;
}

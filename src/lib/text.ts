/** Slovenský plurál: „1 fotka“, „3 fotky“, „5 fotiek“. */
export function plural(count: number, one: string, few: string, many: string) {
  if (count === 1) return `${count} ${one}`;
  if (count >= 2 && count <= 4) return `${count} ${few}`;
  return `${count} ${many}`;
}

/** Malé písmená bez diakritiky, aby „kosice“ našlo „Košice“. */
export function normalize(value: string) {
  return value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();
}

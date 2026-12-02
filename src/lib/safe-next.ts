/**
 * Len cesta v tejto aplikácii. Rozparsovanie voči fiktívnemu pôvodu zachytí aj „//host“
 * a „/\host“, ktoré prehliadače berú ako adresu iného webu.
 */
export function safeNext(next: string | undefined) {
  if (!next) return "/";
  const base = "http://rodokmen.invalid";
  try {
    const url = new URL(next, base);
    if (url.origin !== base || next.includes("\\") || url.pathname === "/kto-ste") return "/";
    return url.pathname + url.search;
  } catch {
    return "/";
  }
}

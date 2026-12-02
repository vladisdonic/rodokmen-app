/**
 * Odkazy len na web, e-mail, telefón alebo v rámci stránky (nie javascript: a pod.).
 * Relatívny odkaz nesmie pokračovať `/` ani `\` – prehliadač by ho otvoril ako `//iná-doména`.
 * Vlastný súbor bez závislostí, aby ho mohli používať aj klientske komponenty bez editora (tiptap).
 */
export function isSafeHref(href: unknown): href is string {
  if (typeof href !== "string" || href.length > 2000) return false;
  return /^(https?:\/\/|mailto:|tel:|\/(?![/\\])|#)/i.test(href);
}

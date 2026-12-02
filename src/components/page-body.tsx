import type { JSONContent } from "@tiptap/core";
import { renderToReactElement } from "@tiptap/static-renderer/pm/react";
import { pageExtensions } from "@/lib/page-content";

/** Obsah, ktorý nesedí so schémou (ručná úprava v DB, odobraté rozšírenie), nesmie zhodiť celú stránku. */
function renderBody(body: JSONContent) {
  try {
    return renderToReactElement({ content: body, extensions: pageExtensions });
  } catch (error) {
    console.error(error);
    return <p className="text-ink-3">Text sa nepodarilo zobraziť. Skúste ho otvoriť cez „Upraviť“ a uložiť znova.</p>;
  }
}

/** Uložený text stránky (Tiptap JSON) vykreslený na serveri, bez editora. */
export function PageBody({ body, className = "" }: { body: JSONContent; className?: string }) {
  return <article className={`page-content ${className}`}>{renderBody(body)}</article>;
}

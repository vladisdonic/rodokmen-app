import { getSchema, type JSONContent } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { UserError } from "./errors";
import { isSafeHref } from "./safe-href";

export { isSafeHref };

/** Rovnaké rozšírenia pre editor, zobrazenie aj kontrolu na serveri. */
export const pageExtensions = [
  StarterKit.configure({
    heading: { levels: [2, 3] },
    code: false,
    codeBlock: false,
    link: {
      openOnClick: false,
      autolink: true,
      defaultProtocol: "https",
      isAllowedUri: (url) => isSafeHref(url),
    },
  }),
];

export const MAX_PAGE_CHARS = 200_000;

const schema = getSchema(pageExtensions);

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * Povolené atribúty uzla alebo značky; ostatné (class, target, rel…) zahodíme a schéma doplní predvolené.
 * `undefined` = žiadne vlastné atribúty.
 */
function allowedAttrs(type: unknown, attrs: unknown): Record<string, unknown> | undefined {
  const source = isObject(attrs) ? attrs : {};
  switch (type) {
    case "heading":
      return { level: source.level === 3 ? 3 : 2 };
    case "orderedList":
      return Number.isInteger(source.start) && (source.start as number) >= 1 && (source.start as number) < 10_000
        ? { start: source.start }
        : undefined;
    case "link":
      if (!isSafeHref(source.href)) throw new UserError("Odkaz musí začínať https://, mailto: alebo tel:.");
      return { href: source.href };
    default:
      return undefined;
  }
}

function sanitize(item: unknown) {
  if (!isObject(item)) return;
  const attrs = allowedAttrs(item.type, item.attrs);
  if (attrs) item.attrs = attrs;
  else delete item.attrs;
  if (Array.isArray(item.marks)) item.marks.forEach(sanitize);
  if (Array.isArray(item.content)) item.content.forEach(sanitize);
}

/**
 * Overí obsah z editora (JSON ako text) voči schéme – neznáme uzly, zlé vnorenie, nebezpečné odkazy,
 * nepovolené atribúty – a vráti ho normalizovaný. Text, lebo `attrs` z editora nie sú obyčajné objekty
 * a server action by ich neprenieslo.
 */
export function parsePageBody(input: string): JSONContent {
  if (input.length > MAX_PAGE_CHARS) throw new UserError("Text je príliš dlhý.");
  try {
    const raw: unknown = JSON.parse(input);
    sanitize(raw);
    const node = schema.nodeFromJSON(raw);
    node.check();
    return node.toJSON();
  } catch (error) {
    if (error instanceof UserError) throw error;
    throw new UserError("Text sa nepodarilo uložiť, obsahuje nepodporované prvky.");
  }
}

/** Príbeh osoby je stránka so slugom podľa jej uuid (zmestí sa do `[a-z0-9-]{1,60}`). */
export const personStorySlug = (personUuid: string) => `osoba-${personUuid}`;

export const STORY_TITLE = "Príbeh";

/** Prázdny dokument pre editor, keď príbeh ešte nikto nenapísal. */
export const EMPTY_PAGE_BODY: JSONContent = { type: "doc", content: [{ type: "paragraph" }] };

/** Text bez písmen (prázdne odseky, len oddeľovač) – na stránke ho ukážeme ako nenapísaný. */
export function isBlankPageBody(body: JSONContent) {
  try {
    return schema.nodeFromJSON(body).textContent.trim() === "";
  } catch {
    // Neplatný obsah nech radšej vykreslí PageBody s upozornením.
    return false;
  }
}

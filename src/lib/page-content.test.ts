import { describe, expect, it } from "vitest";
import type { JSONContent } from "@tiptap/core";
import { EMPTY_PAGE_BODY, isBlankPageBody as isBlank, isSafeHref, parsePageBody as parseText, personStorySlug } from "./page-content";

const parsePageBody = (body: unknown) => parseText(JSON.stringify(body));
const isBlankPageBody = (body: unknown) => isBlank(body as JSONContent);

const doc = (...content: unknown[]) => ({ type: "doc", content });
const text = (value: string, marks?: unknown[]) => ({ type: "text", text: value, ...(marks && { marks }) });
const paragraph = (...content: unknown[]) => ({ type: "paragraph", content });
const link = (href: string) => text("odkaz", [{ type: "link", attrs: { href } }]);

describe("isSafeHref", () => {
  it("allows web, mail, phone and internal links", () => {
    for (const href of ["https://archiv.sk", "http://x.sk", "mailto:a@b.sk", "tel:+421900", "/osoba/1", "#hore"]) {
      expect(isSafeHref(href)).toBe(true);
    }
  });

  it("rejects script and protocol-relative links", () => {
    for (const href of ["javascript:alert(1)", " JavaScript:alert(1)", "data:text/html,x", "//evil.sk", "/\\evil.sk", "", null]) {
      expect(isSafeHref(href)).toBe(false);
    }
  });
});

describe("parsePageBody", () => {
  it("accepts headings, lists and safe links", () => {
    const body = doc(
      { type: "heading", attrs: { level: 2 }, content: [text("Nadpis")] },
      { type: "bulletList", content: [{ type: "listItem", content: [paragraph(text("bod"))] }] },
      paragraph(link("https://archiv.sk")),
    );
    const parsed = parsePageBody(body);
    expect(parsed.content?.[0]).toMatchObject({ type: "heading", attrs: { level: 2 } });
    expect(parsed.content).toHaveLength(3);
  });

  it("rejects unknown nodes and wrong nesting", () => {
    expect(() => parsePageBody(doc({ type: "script", content: [text("x")] }))).toThrow(/nepodporované/);
    expect(() => parsePageBody(doc(text("text priamo v dokumente")))).toThrow(/nepodporované/);
    expect(() => parseText("<p>html</p>")).toThrow(/nepodporované/);
  });

  it("keeps node attributes from the editor", () => {
    expect(parsePageBody(doc({ type: "heading", attrs: { level: 3 }, content: [text("Kontakt")] })).content?.[0].attrs).toMatchObject({ level: 3 });
  });

  it("drops attributes the editor does not set", () => {
    const parsed = parsePageBody(
      doc(
        { type: "heading", attrs: { level: 1, class: "fixed inset-0" }, content: [text("H")] },
        paragraph(text("odkaz", [{ type: "link", attrs: { href: "https://archiv.sk", class: "fixed inset-0", target: "_top" } }])),
      ),
    );
    expect(parsed.content?.[0].attrs).toEqual({ level: 2 });
    const linkAttrs = parsed.content?.[1].content?.[0].marks?.[0].attrs;
    expect(linkAttrs).toMatchObject({ href: "https://archiv.sk", class: null, target: "_blank" });
  });

  it("rejects unsafe links", () => {
    expect(() => parsePageBody(doc(paragraph(link("javascript:alert(1)"))))).toThrow(/Odkaz/);
  });

  it("rejects oversized content", () => {
    expect(() => parsePageBody(doc(paragraph(text("x".repeat(250_000)))))).toThrow(/dlhý/);
  });
});

describe("isBlankPageBody", () => {
  it("treats empty paragraphs and a lone divider as blank", () => {
    expect(isBlankPageBody(EMPTY_PAGE_BODY)).toBe(true);
    expect(isBlankPageBody(doc(paragraph(text("  ")), { type: "horizontalRule" }))).toBe(true);
  });

  it("sees any written text", () => {
    expect(isBlankPageBody(doc(paragraph(), { type: "heading", attrs: { level: 2 }, content: [text("Detstvo")] }))).toBe(false);
  });

  it("leaves invalid content to the renderer", () => {
    expect(isBlankPageBody(doc({ type: "script" }))).toBe(false);
  });
});

describe("personStorySlug", () => {
  it("fits the page id format", () => {
    expect(personStorySlug("3f1c2b9a-0d4e-4c55-9a1b-2e6f7a8b9c0d")).toMatch(/^[a-z0-9-]{1,60}$/);
  });
});

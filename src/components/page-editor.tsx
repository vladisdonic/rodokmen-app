"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { EditorContent, useEditor, useEditorState, type Editor, type JSONContent } from "@tiptap/react";
import {
  Bold,
  Heading2,
  Heading3,
  Italic,
  Link as LinkIcon,
  List,
  ListOrdered,
  Minus,
  Quote,
  Redo2,
  Undo2,
} from "lucide-react";
import type { ActionResult } from "@/app/actions/edits";
import { FormStatus, SubmitButton } from "@/components/form-status";
import { isSafeHref, pageExtensions } from "@/lib/page-content";

function ToolButton({
  label,
  active,
  disabled,
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      // Nestratiť výber v editore kliknutím na tlačidlo.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className={`flex size-11 items-center justify-center rounded-control disabled:opacity-40 ${
        active ? "bg-raised text-accent" : "text-ink-2 hover:bg-raised hover:text-ink"
      }`}
    >
      {children}
    </button>
  );
}

function Toolbar({ editor }: { editor: Editor }) {
  const state = useEditorState({
    editor,
    selector: ({ editor }) => ({
      h2: editor.isActive("heading", { level: 2 }),
      h3: editor.isActive("heading", { level: 3 }),
      bold: editor.isActive("bold"),
      italic: editor.isActive("italic"),
      bulletList: editor.isActive("bulletList"),
      orderedList: editor.isActive("orderedList"),
      blockquote: editor.isActive("blockquote"),
      link: editor.isActive("link"),
      canUndo: editor.can().undo(),
      canRedo: editor.can().redo(),
    }),
  });
  const chain = () => editor.chain().focus();

  function editLink() {
    const current = editor.getAttributes("link").href as string | undefined;
    const href = window.prompt("Adresa odkazu (prázdne = zrušiť odkaz)", current ?? "https://");
    if (href === null) return;
    if (href.trim() === "" || href.trim() === "https://") {
      chain().extendMarkRange("link").unsetLink().run();
    } else if (isSafeHref(href.trim())) {
      chain().extendMarkRange("link").setLink({ href: href.trim() }).run();
    } else {
      window.alert("Odkaz musí začínať https://, mailto: alebo tel:.");
    }
  }

  return (
    <div
      role="toolbar"
      aria-label="Formátovanie"
      className="sticky top-0 z-10 flex flex-wrap gap-0.5 rounded-t-panel border-b border-edge-2 bg-panel-deep p-1"
    >
      <ToolButton label="Nadpis" active={state.h2} onClick={() => chain().toggleHeading({ level: 2 }).run()}>
        <Heading2 size={18} strokeWidth={1.6} />
      </ToolButton>
      <ToolButton label="Podnadpis" active={state.h3} onClick={() => chain().toggleHeading({ level: 3 }).run()}>
        <Heading3 size={18} strokeWidth={1.6} />
      </ToolButton>
      <ToolButton label="Tučné" active={state.bold} onClick={() => chain().toggleBold().run()}>
        <Bold size={18} strokeWidth={1.6} />
      </ToolButton>
      <ToolButton label="Kurzíva" active={state.italic} onClick={() => chain().toggleItalic().run()}>
        <Italic size={18} strokeWidth={1.6} />
      </ToolButton>
      <ToolButton label="Odrážky" active={state.bulletList} onClick={() => chain().toggleBulletList().run()}>
        <List size={18} strokeWidth={1.6} />
      </ToolButton>
      <ToolButton label="Číslovaný zoznam" active={state.orderedList} onClick={() => chain().toggleOrderedList().run()}>
        <ListOrdered size={18} strokeWidth={1.6} />
      </ToolButton>
      <ToolButton label="Citát" active={state.blockquote} onClick={() => chain().toggleBlockquote().run()}>
        <Quote size={18} strokeWidth={1.6} />
      </ToolButton>
      <ToolButton label="Odkaz" active={state.link} onClick={editLink}>
        <LinkIcon size={18} strokeWidth={1.6} />
      </ToolButton>
      <ToolButton label="Oddeľovač" onClick={() => chain().setHorizontalRule().run()}>
        <Minus size={18} strokeWidth={1.6} />
      </ToolButton>
      <span className="ml-auto flex gap-0.5">
        <ToolButton label="Späť" disabled={!state.canUndo} onClick={() => chain().undo().run()}>
          <Undo2 size={18} strokeWidth={1.6} />
        </ToolButton>
        <ToolButton label="Znova" disabled={!state.canRedo} onClick={() => chain().redo().run()}>
          <Redo2 size={18} strokeWidth={1.6} />
        </ToolButton>
      </span>
    </div>
  );
}

export type PageSaveInput = { version: number; title: string; body: string };

/**
 * Editor textovej stránky (návod, príbeh osoby). `save` je server action s naviazaným cieľom;
 * bez `title` sa pole nadpisu nezobrazí.
 */
export function PageEditor({
  save,
  version,
  title,
  body,
  doneHref,
  label,
  saveLabel,
}: {
  save: (input: PageSaveInput) => Promise<ActionResult>;
  version: number;
  title?: string;
  body: JSONContent;
  /** Kam sa vrátiť po uložení alebo zrušení. */
  doneHref: string;
  /** Prístupný názov textového poľa, napr. „Text návodu“. */
  label: string;
  saveLabel: string;
}) {
  const router = useRouter();
  const [titleValue, setTitleValue] = useState(title ?? "");
  const [dirty, setDirty] = useState(false);
  const [state, setState] = useState<ActionResult | null>(null);
  const [pending, startTransition] = useTransition();

  const editor = useEditor({
    extensions: pageExtensions,
    content: body,
    // Pri SSR sa editor vytvorí až na klientovi (inak nesedí hydratácia).
    immediatelyRender: false,
    editorProps: {
      attributes: { class: "page-content min-h-[50vh] px-4 py-5 outline-none md:px-6", "aria-label": label },
    },
    onUpdate: () => setDirty(true),
  });

  // Upozorniť pred odchodom so zmenami: zatvorenie karty a obnovenie (beforeunload) aj odkazy v aplikácii,
  // ktoré idú cez router a beforeunload nespustia. Zachytávame ešte pred Reactom (capture na document).
  useEffect(() => {
    if (!dirty) return;
    const warnUnload = (event: BeforeUnloadEvent) => event.preventDefault();
    const warnLink = (event: MouseEvent) => {
      const link = (event.target as Element | null)?.closest?.("a[href]");
      // Odkaz do novej karty stránku neopúšťa.
      if (!link || event.defaultPrevented || event.metaKey || event.ctrlKey || link.getAttribute("target") === "_blank") return;
      if (!window.confirm("Máte neuložené zmeny. Naozaj odísť bez uloženia?")) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", warnUnload);
    document.addEventListener("click", warnLink, true);
    return () => {
      window.removeEventListener("beforeunload", warnUnload);
      document.removeEventListener("click", warnLink, true);
    };
  }, [dirty]);

  function submit() {
    if (!editor) return;
    startTransition(async () => {
      const result = await save({ version, title: titleValue, body: JSON.stringify(editor.getJSON()) });
      setState(result);
      if (result.ok) {
        setDirty(false);
        router.push(doneHref);
      }
    });
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
      className="flex flex-col gap-6"
    >
      {title !== undefined && (
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="text-ink-3">Nadpis</span>
          <input
            value={titleValue}
            onChange={(event) => {
              setTitleValue(event.target.value);
              setDirty(true);
            }}
            maxLength={200}
            required
            className="h-12 w-full rounded-control border border-edge-2 bg-panel-deep px-3 font-serif text-2xl text-ink outline-none focus:border-edge-3"
          />
        </label>
      )}

      <div className="rounded-panel border border-edge-2 bg-panel-deep focus-within:border-edge-3">
        {editor ? (
          <>
            <Toolbar editor={editor} />
            <EditorContent editor={editor} />
          </>
        ) : (
          <div className="min-h-[50vh] animate-pulse rounded-panel" aria-label="Načítavam editor" />
        )}
      </div>

      <div className="flex flex-wrap items-center justify-end gap-4">
        <FormStatus state={state} />
        <Link href={doneHref} className="min-h-11 content-center px-2 text-sm text-ink-2 hover:text-ink">
          Zrušiť
        </Link>
        <SubmitButton pending={pending} disabled={!editor}>
          {saveLabel}
        </SubmitButton>
      </div>
    </form>
  );
}

"use client";

import { useActionState, useRef, useState } from "react";
import { Pencil } from "lucide-react";
import { updateMedia, type ActionResult } from "@/app/actions/edits";
import { MEDIA_NOUN, changedDetails, sourceLink, type MediaItem } from "@/lib/media";
import { fieldClass } from "./field-styles";

type Details = Pick<MediaItem, "id" | "title" | "year" | "place" | "source"> & { kind?: MediaItem["kind"] };

/** Zdroj fotografie; celý http(s) odkaz je klikateľný, ostatný text sa zobrazí ako je. */
export function SourceText({ source }: { source: string }) {
  const href = sourceLink(source);
  return href ? (
    <a href={href} target="_blank" rel="noopener noreferrer" className="break-all underline underline-offset-[3px]">
      {source}
    </a>
  ) : (
    <>{source}</>
  );
}

/** Tlačidlo „Upraviť údaje“ a formulár s názvom, rokom, miestom a zdrojom; zmena ide do histórie. */
export function MediaDetailsEditor({ item }: { item: Details }) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const close = () => {
    setOpen(false);
    buttonRef.current?.focus();
  };
  return (
    <div className="flex flex-col items-start gap-3">
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="flex min-h-11 items-center gap-2 rounded-control border border-edge-2 px-3 text-sm text-ink-2 hover:text-ink"
      >
        <Pencil size={14} aria-hidden="true" /> Upraviť údaje
      </button>
      {open && <Form item={item} onDone={close} />}
    </div>
  );
}

function Form({ item, onDone }: { item: Details; onDone: () => void }) {
  const noun = MEDIA_NOUN[item.kind ?? "photo"];
  const initial = { title: item.title, year: String(item.year ?? ""), place: item.place ?? "", source: item.source ?? "" };
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(async (previous, formData) => {
    const changed = changedDetails(initial, formData);
    // Bez zmeny netreba volať server; posielajú sa len upravené polia, aby sme neprepísali cudziu súbežnú úpravu.
    if ([...changed].length === 0) {
      onDone();
      return null;
    }
    const result = await updateMedia(item.id, previous, changed);
    if (result.ok) onDone();
    return result;
  }, null);

  return (
    <form action={action} aria-label={noun.details} className="flex w-full flex-col gap-3 rounded-card bg-panel-deep p-3 text-sm">
      <label className="flex flex-col gap-1.5">
        <span className="text-ink-3">Názov</span>
        <input name="title" defaultValue={item.title} required maxLength={300} autoFocus className={fieldClass} />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5">
          <span className="text-ink-3">Rok</span>
          <input name="year" defaultValue={item.year ?? ""} inputMode="numeric" pattern="\d{4}" placeholder="napr. 1965" className={fieldClass} />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-ink-3">Miesto</span>
          <input name="place" defaultValue={item.place ?? ""} maxLength={2000} placeholder="napr. Trebišov" className={fieldClass} />
        </label>
      </div>
      <label className="flex flex-col gap-1.5">
        <span className="text-ink-3">{noun.source}</span>
        <input name="source" defaultValue={item.source ?? ""} maxLength={2000} placeholder="napr. album babky Márie, archív obce" className={fieldClass} />
      </label>
      <div className="flex items-center justify-between gap-3">
        <span role="status" className="text-[13px] text-[#f3c2c9]">
          {state && !state.ok ? state.error : ""}
        </span>
        <div className="flex gap-2">
          <button type="button" onClick={onDone} className="min-h-11 rounded-control border border-edge-2 px-4">
            Zrušiť
          </button>
          <button type="submit" disabled={pending} className="min-h-11 rounded-control bg-accent px-4 font-semibold text-night disabled:opacity-60">
            {pending ? "Ukladám…" : "Uložiť"}
          </button>
        </div>
      </div>
    </form>
  );
}

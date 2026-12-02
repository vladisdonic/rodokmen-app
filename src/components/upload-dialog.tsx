"use client";

import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { finishVideoUpload, requestVideoUpload, uploadMedia } from "@/app/actions/edits";
import { DOC_TYPES, type DocType } from "@/lib/media";
import { FORMAT_NAMES, LIMITS, acceptFor, formatMB, validateFile, validateUpload, type UploadKind } from "@/lib/media-limits";
import { shrinkImage } from "@/lib/resize-image";
import { putWithProgress, videoPoster } from "@/lib/video-upload";
import type { SearchItem } from "@/lib/search";
import { fieldClass } from "./field-styles";
import { PersonPicker } from "./person-picker";

type Props = {
  /** `photo` = fotky a videá (aj viac naraz), `document` = jeden dokument. */
  kind: "photo" | "document";
  people: SearchItem[];
  albums?: string[];
  defaultPeople?: number[];
  defaultDocType?: DocType;
  defaultTitle?: string;
  /** Osoba, ktorej sa dá nahratá fotka rovno nastaviť ako ilustračný obrázok. */
  portraitPersonId?: number;
  onClose: () => void;
};

const field = fieldClass;

/** Nahranie fotiek a videí (aj viac naraz) alebo jedného dokumentu, s osobami, rokom a miestom. */
export function UploadDialog({
  kind,
  people,
  albums = [],
  defaultPeople = [],
  defaultDocType,
  defaultTitle,
  portraitPersonId,
  onClose,
}: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [tagged, setTagged] = useState<number[]>(defaultPeople);
  const [progress, setProgress] = useState<{ done: number; total: number; percent?: number } | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const byId = new Map(people.map((item) => [item.id, item]));
  const canSetPortrait = kind === "photo" && portraitPersonId !== undefined && tagged.includes(portraitPersonId);

  useEffect(() => {
    dialogRef.current?.showModal();
    // Zatvorenie dialógu (aj odchod zo stránky) zruší rozbehnuté nahrávanie videa.
    return () => abortRef.current?.abort();
  }, []);

  async function submit(form: HTMLFormElement) {
    const data = new FormData(form);
    const files = data.getAll("files").filter((file): file is File => file instanceof File && file.size > 0);
    if (files.length === 0) {
      setErrors(["Vyberte súbor."]);
      return;
    }
    setErrors([]);
    setProgress({ done: 0, total: files.length });
    const abort = new AbortController();
    abortRef.current = abort;
    const failed: string[] = [];
    const wantPortrait = canSetPortrait && data.get("portrait") === "on";
    let portraitSet = false;
    for (const [position, original] of files.entries()) {
      if (abort.signal.aborted) break;
      const checked = validateFile(kind === "document" ? ["document"] : ["photo", "video"], original);
      const upload = new FormData();
      for (const key of ["folder", "year", "place", "source", "doc_type", "transcript"]) {
        const value = data.get(key);
        if (typeof value === "string") upload.set(key, value);
      }
      const title = data.get("title");
      upload.set("title", typeof title === "string" && title.trim() && files.length === 1 ? title : original.name);
      for (const id of tagged) upload.append("people", String(id));
      // Pri viacerých fotkách sa ilustračnou stane prvá úspešne nahratá.
      const portrait = wantPortrait && !portraitSet && checked.ok && checked.kind === "photo";
      if (portrait) upload.set("portrait_for", String(portraitPersonId));
      // Výpadok spojenia alebo chyba servera nesmie nechať dialóg visieť na „Nahrávam…“.
      try {
        const error = !checked.ok
          ? checked.error
          : checked.kind === "video"
            ? await uploadVideo(original, checked.type, upload, abort.signal, (fraction) =>
                setProgress({ done: position, total: files.length, percent: Math.round(fraction * 100) }),
              )
            : await uploadFile(original, checked.kind, checked.type, upload);
        if (error) failed.push(`${original.name}: ${error}`);
        else if (portrait) portraitSet = true;
      } catch {
        if (abort.signal.aborted) break;
        failed.push(`${original.name}: nahrávanie zlyhalo, skúste to znova.`);
      }
      setProgress({ done: position + 1, total: files.length });
    }
    abortRef.current = null;
    if (abort.signal.aborted) return;
    setErrors(failed);
    if (failed.length === 0) onClose();
  }

  /** Fotka alebo dokument cez server action; obrázok sa najprv zmenší (aj HEIC). Vráti chybu alebo `null`. */
  async function uploadFile(original: File, fileKind: UploadKind, type: string, upload: FormData) {
    const file = type === "application/pdf" ? original : await shrinkImage(original);
    const checked = validateUpload(fileKind, file, LIMITS.actionFile);
    if (!checked.ok) return checked.error;
    upload.set("file", file);
    upload.set("kind", fileKind);
    const result = await uploadMedia(null, upload);
    return result.ok ? null : result.error;
  }

  /** Video priamo do úložiska cez podpísanú URL, poster zo snímky v prehliadači (súbežne), potom záznam. */
  async function uploadVideo(file: File, type: string, upload: FormData, signal: AbortSignal, onProgress: (fraction: number) => void) {
    upload.set("name", file.name);
    upload.set("type", type);
    upload.set("size", String(file.size));
    const ticket = await requestVideoUpload(upload);
    if (!ticket.ok) return ticket.error;
    const poster = videoPoster(file);
    try {
      await putWithProgress(ticket.url, file, ticket.type, onProgress, signal);
    } catch (error) {
      if (signal.aborted) throw error;
      return "Video sa nepodarilo nahrať. Skontrolujte pripojenie a skúste to znova.";
    }
    upload.set("ticket", ticket.ticket);
    const frame = await poster;
    if (frame) upload.set("poster", new File([frame], "poster.jpg", { type: "image/jpeg" }));
    const result = await finishVideoUpload(null, upload);
    return result.ok ? null : result.error;
  }

  const busy = progress !== null && progress.done < progress.total;

  return (
    <dialog
      ref={dialogRef}
      onClose={() => {
        abortRef.current?.abort();
        onClose();
      }}
      // Escape počas nahrávania by ho omylom zrušil; zavrieť sa dá krížikom.
      onCancel={(event) => {
        if (abortRef.current) event.preventDefault();
      }}
      aria-labelledby="upload-title"
      className="m-auto w-[min(560px,calc(100%-32px))] rounded-panel border border-edge-2 bg-panel p-0 text-ink backdrop:bg-night/80 backdrop:backdrop-blur-sm"
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void submit(event.currentTarget);
        }}
        className="flex flex-col gap-4 p-5"
      >
        <div className="flex items-start justify-between gap-4">
          <h2 id="upload-title" className="font-serif text-[30px] leading-none">
            {kind === "photo" ? "Nahrať fotky a videá" : "Nahrať dokument"}
          </h2>
          <button type="button" aria-label="Zavrieť" onClick={() => dialogRef.current?.close()} className="flex size-11 items-center justify-center rounded-full">
            <X size={18} strokeWidth={1.6} aria-hidden="true" />
          </button>
        </div>

        <label className="flex flex-col gap-1.5 text-sm">
          <span className="text-ink-3">{kind === "photo" ? "Fotky a videá" : "Súbor (PDF alebo sken)"}</span>
          <input
            name="files"
            type="file"
            required
            multiple={kind === "photo"}
            accept={kind === "photo" ? acceptFor(["photo", "video"]) : acceptFor(["document"])}
            className="text-sm file:mr-3 file:h-11 file:rounded-control file:border-0 file:bg-raised file:px-4 file:text-ink"
          />
          <span className="text-[13px] text-ink-3">
            {kind === "photo"
              ? `Fotky do ${formatMB(LIMITS.photoOriginal)} (${FORMAT_NAMES.photo}), videá do ${formatMB(LIMITS.video)} (${FORMAT_NAMES.video}).`
              : `PDF do ${formatMB(LIMITS.actionFile)}, sken ako obrázok do ${formatMB(LIMITS.photoOriginal)}.`}
          </span>
        </label>

        {kind === "document" ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5 text-sm">
              <span className="text-ink-3">Typ</span>
              <select name="doc_type" defaultValue={defaultDocType ?? "other"} className={field}>
                {DOC_TYPES.map((type) => (
                  <option key={type.id} value={type.id}>
                    {type.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1.5 text-sm">
              <span className="text-ink-3">Názov</span>
              <input name="title" defaultValue={defaultTitle} placeholder="napr. Krstný záznam Vojtecha" className={field} />
            </label>
          </div>
        ) : (
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="text-ink-3">Album</span>
            <input name="folder" list="albums" maxLength={2000} placeholder="napr. Naši spoločné" className={field} />
            <datalist id="albums">
              {albums.map((album) => (
                <option key={album} value={album} />
              ))}
            </datalist>
          </label>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="text-ink-3">Rok</span>
            <input name="year" inputMode="numeric" pattern="\d{4}" placeholder="napr. 1965" className={field} />
          </label>
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="text-ink-3">Miesto</span>
            <input name="place" maxLength={2000} placeholder="napr. Trebišov" className={field} />
          </label>
        </div>

        {kind === "photo" && (
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="text-ink-3">Zdroj fotografie</span>
            <input name="source" maxLength={2000} placeholder="napr. album babky Márie, archív obce" className={field} />
          </label>
        )}

        <div className="flex flex-col gap-2 text-sm">
          <span className="text-ink-3">Kto je na {kind === "photo" ? "fotke alebo videu" : "dokumente"}</span>
          {tagged.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {tagged.map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTagged((list) => list.filter((item) => item !== id))}
                  className="flex min-h-9 items-center gap-1.5 rounded-full border border-edge-2 px-3 text-[13px]"
                  aria-label={`Odobrať ${byId.get(id)?.name}`}
                >
                  {byId.get(id)?.name} <X size={14} aria-hidden="true" />
                </button>
              ))}
            </div>
          )}
          <PersonPicker items={people} exclude={tagged} onPick={(item) => setTagged((list) => [...list, item.id])} />
        </div>

        {canSetPortrait && (
          <label className="flex min-h-11 items-center gap-3 text-sm">
            <input name="portrait" type="checkbox" className="size-4 accent-accent" />
            <span>
              Použiť ako ilustračný obrázok – {byId.get(portraitPersonId)?.name}
              <span className="block text-[13px] text-ink-3">Pri viacerých fotkách sa použije prvá nahratá.</span>
            </span>
          </label>
        )}

        {kind === "document" && (
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="text-ink-3">Prepis (nepovinné)</span>
            <textarea name="transcript" rows={4} className="rounded-control border border-edge-2 bg-panel-deep p-3 text-sm text-ink outline-none focus:border-edge-3" />
          </label>
        )}

        {errors.length > 0 && (
          <ul role="alert" className="rounded-control bg-[#3a1f2a] px-3 py-2 text-[13px] text-[#f3c2c9]">
            {errors.map((error) => (
              <li key={error}>{error}</li>
            ))}
          </ul>
        )}

        <div className="flex items-center justify-end gap-3">
          {progress && (
            <span className="text-[13px] text-ink-3" aria-live="polite">
              {progress.percent !== undefined && progress.done < progress.total ? `Video ${progress.percent} % · ` : ""}
              {progress.done} / {progress.total}
            </span>
          )}
          <button
            type="submit"
            disabled={busy}
            className="min-h-11 rounded-control bg-accent px-5 text-sm font-semibold text-night disabled:opacity-60"
          >
            {busy ? "Nahrávam…" : "Nahrať"}
          </button>
        </div>
      </form>
    </dialog>
  );
}

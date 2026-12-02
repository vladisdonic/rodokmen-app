"use client";

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type PointerEvent } from "react";
import { Crosshair, ScanFace, ScanSearch, Trash2, X } from "lucide-react";
import { addGuest, tagPerson } from "@/app/actions/edits";
import { FormStatus } from "@/components/form-status";
import { PersonPicker } from "@/components/person-picker";
import { placedTags, taggedPersonIds, type TagView } from "@/lib/photo-tag-views";
import { GUEST_LABEL_MAX, MIN_BOX, boxAround, boxFromDrag, iou, nudgeBox, type Box, type Point } from "@/lib/photo-tags";
import type { SearchItem } from "@/lib/search";
import { moveTag, removeTag, useSave } from "./tag-actions";
import { FaceLabel } from "./tagged-photo";
import { boxStyle, useImageRect } from "./use-image-rect";

type Props = {
  mediaId: string;
  src: string;
  title: string;
  tags: TagView[];
  people: SearchItem[];
  onClose: () => void;
};

/** Ťahanie kratšie ako toto (px) je ťuknutie – vloží sa rámček predvolenej veľkosti. */
const TAP_PX = 8;

/**
 * Celá obrazovka na označovanie: ťahaním nakresliť rámček okolo tváre (alebo ťuknúť), potom vybrať
 * osobu z rodokmeňa alebo napísať, kto to je. Každá zmena sa hneď uloží do histórie zmien.
 */
export function TagEditor({ mediaId, src, title, tags, people, onClose }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const { imgRef, rect, measure } = useImageRect();
  const [drag, setDrag] = useState<{ start: Point; end: Point } | null>(null);
  /** Rámček, ktorý sa práve kreslí klávesnicou (ešte nepotvrdený). */
  const [keyBox, setKeyBox] = useState<Box | null>(null);
  const photoRef = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState<Box | null>(null);
  /** Označenie, ktorému sa práve kreslí (nová) poloha. */
  const [target, setTarget] = useState<TagView | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  /** Návrhy z detekcie tvárí – neukladajú sa, ťuknutie z návrhu spraví rozkreslený rámček. */
  const [suggestions, setSuggestions] = useState<Box[] | null>(null);
  const [detecting, setDetecting] = useState<"idle" | "loading" | "error">("idle");
  const { pending, result, save } = useSave();

  useEffect(() => {
    dialogRef.current?.showModal();
  }, []);

  const placed = placedTags(tags);

  const toPoint = (event: PointerEvent<HTMLDivElement>): Point => {
    const bounds = event.currentTarget.getBoundingClientRect();
    return { x: (event.clientX - bounds.left) / bounds.width, y: (event.clientY - bounds.top) / bounds.height };
  };

  const finishDrag = (event: PointerEvent<HTMLDivElement>) => {
    if (!drag || !rect) return;
    const end = toPoint(event);
    setDrag(null);
    const moved = Math.hypot((end.x - drag.start.x) * rect.width, (end.y - drag.start.y) * rect.height);
    let box = boxFromDrag(drag.start, end);
    if (moved < TAP_PX || box.w < MIN_BOX * 2 || box.h < MIN_BOX * 2) box = boxAround(drag.start, rect.width / rect.height);
    place(box);
  };

  /** Hotový rámček: nová poloha vybraného označenia, alebo rozkreslený rámček na priradenie osoby. */
  const place = (box: Box) => {
    if (target) save(() => moveTag(mediaId, target, box), () => setTarget(null));
    else setDraft(box);
  };

  /** Bez myši: Enter vloží rámček do stredu, šípky ho posúvajú, so Shiftom menia veľkosť, Enter potvrdí. */
  const onPhotoKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!rect || pending) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (!keyBox) {
        setDraft(null);
        setKeyBox(boxAround({ x: 0.5, y: 0.5 }, rect.width / rect.height, 0.2));
      } else {
        setKeyBox(null);
        place(keyBox);
      }
    } else if (keyBox && event.key.startsWith("Arrow")) {
      event.preventDefault();
      setKeyBox(nudgeBox(keyBox, event.key, event.shiftKey));
    } else if (keyBox && event.key === "Escape") {
      event.preventDefault();
      setKeyBox(null);
    }
  };

  const cancel = () => {
    setDraft(null);
    setTarget(null);
    setDrag(null);
    setKeyBox(null);
  };

  const findFaces = async () => {
    const image = imgRef.current;
    if (!image) return;
    setDetecting("loading");
    try {
      const { detectFaces } = await import("./face-detection");
      setSuggestions(await detectFaces(image));
      setDetecting("idle");
    } catch (failure) {
      console.error(failure);
      setDetecting("error");
    }
  };

  // Návrh, ktorý už prekrýva označenú tvár (alebo rozkreslený rámček), sa neukazuje.
  const openSuggestions = (suggestions ?? []).filter(
    (box) => !placed.some((tag) => iou(tag.box, box) > 0.3) && !(draft && iou(draft, box) > 0.3),
  );

  const preview = drag ? boxFromDrag(drag.start, drag.end) : (keyBox ?? draft);

  return (
    <dialog
      ref={dialogRef}
      aria-label="Označiť ľudí na fotke"
      // Editor môže byť vnorený v lightboxe (tiež <dialog>) – jeho zatvorenie nesmie zavrieť aj ten.
      onClose={(event) => {
        event.stopPropagation();
        onClose();
      }}
      onCancel={(event) => {
        event.stopPropagation();
        // Escape najprv zruší rozkreslený rámček, až potom zavrie editor.
        if (draft || target || drag || keyBox) {
          event.preventDefault();
          cancel();
        }
      }}
      // Šípky a Escape nesmú prepnúť fotku v lightboxe pod editorom.
      onKeyDown={(event) => event.stopPropagation()}
      className="m-0 size-full max-h-none max-w-none bg-night p-0 text-ink backdrop:bg-night"
    >
      <div className="flex h-full flex-col lg:flex-row">
        <div className="relative flex min-h-0 flex-[1_1_55%] items-center justify-center bg-abyss p-3 lg:flex-1 lg:p-6">
          {/* eslint-disable-next-line @next/next/no-img-element -- súkromné fotky cez /api/media */}
          <img ref={imgRef} src={src} alt={title} onLoad={measure} className="block size-full object-contain select-none" draggable={false} />
          {rect && (
            <div
              ref={photoRef}
              tabIndex={0}
              role="application"
              aria-label="Fotka na označovanie. Enter vloží rámček do stredu, šípky ho posúvajú, Shift a šípky menia veľkosť, Enter potvrdí, Escape zruší."
              onKeyDown={onPhotoKey}
              className={`absolute touch-none outline-none focus-visible:ring-2 focus-visible:ring-accent ${pending ? "cursor-progress" : "cursor-crosshair"}`}
              style={rect}
              onPointerDown={(event) => {
                if (pending || event.button !== 0) return;
                event.currentTarget.setPointerCapture(event.pointerId);
                const point = toPoint(event);
                setDraft(null);
                setKeyBox(null);
                setDrag({ start: point, end: point });
              }}
              onPointerMove={(event) => {
                if (drag) setDrag({ start: drag.start, end: toPoint(event) });
              }}
              onPointerUp={finishDrag}
              onPointerCancel={() => setDrag(null)}
            >
              {placed.map((tag) => {
                const dimmed = target?.key === tag.key;
                return (
                  <span
                    key={tag.key}
                    aria-hidden="true"
                    style={boxStyle(tag.box)}
                    className={`pointer-events-none absolute rounded-[6px] border-2 ${
                      dimmed ? "border-dashed border-ink/40" : selected === tag.key ? "z-10 border-accent" : "border-ink/80"
                    }`}
                  >
                    {!dimmed && <FaceLabel tag={tag} full={false} />}
                  </span>
                );
              })}
              {!target &&
                openSuggestions.map((box, index) => (
                  <button
                    key={`${box.x}:${box.y}`}
                    type="button"
                    aria-label={`Navrhnutá tvár ${index + 1} – označiť`}
                    style={boxStyle(box)}
                    // Klik na návrh nesmie začať kresliť nový rámček.
                    onPointerDown={(event) => event.stopPropagation()}
                    onClick={() => setDraft(box)}
                    className="absolute z-10 rounded-[6px] border-2 border-dashed border-ink/70 bg-ink/5 hover:border-accent hover:bg-accent/10 focus-visible:border-accent"
                  />
                ))}
              {preview && (
                <span
                  aria-hidden="true"
                  style={boxStyle(preview)}
                  className="pointer-events-none absolute z-20 rounded-[6px] border-2 border-dashed border-accent bg-accent/10"
                />
              )}
            </div>
          )}
        </div>

        <aside className="flex max-h-[45dvh] flex-col gap-4 overflow-y-auto border-t border-edge-2 bg-panel p-4 lg:max-h-none lg:w-[360px] lg:flex-none lg:border-t-0 lg:border-l">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 flex-col gap-0.5">
              <p className="text-xs tracking-[0.08em] text-ink-3 uppercase">Označiť ľudí na fotke</p>
              <h2 className="truncate font-serif text-[22px] leading-tight">{title}</h2>
            </div>
            <button
              type="button"
              aria-label="Zavrieť označovanie"
              onClick={() => dialogRef.current?.close()}
              className="flex size-11 flex-none items-center justify-center rounded-full bg-raised"
            >
              <X size={18} strokeWidth={1.6} aria-hidden="true" />
            </button>
          </div>

          {draft ? (
            <div className="flex flex-col gap-3 rounded-card border border-accent/50 bg-panel-deep p-3">
              <p className="text-sm font-medium">Kto je to?</p>
              <PersonPicker
                autoFocus
                items={people}
                exclude={taggedPersonIds(placed)}
                placeholder="Meno z rodokmeňa"
                onPick={(person) => save(() => tagPerson(mediaId, person.id, draft), () => setDraft(null))}
              />
              {/* key: nový rámček = prázdne pole */}
              <GuestForm
                key={`${draft.x}:${draft.y}`}
                pending={pending}
                onSubmit={(label) => save(() => addGuest(mediaId, label, draft), () => setDraft(null))}
              />
              <button type="button" onClick={cancel} className="self-start text-sm text-ink-3 underline underline-offset-[3px] hover:text-ink">
                Zrušiť rámček
              </button>
            </div>
          ) : target ? (
            <div className="flex flex-col gap-2 rounded-card border border-accent/50 bg-panel-deep p-3 text-sm">
              <p>
                Nakreslite na fotke, kde je <strong className="font-medium">{target.name}</strong>.
              </p>
              <p className="text-xs text-ink-3">Klávesnicou: Enter, šípky (so Shiftom veľkosť), Enter.</p>
              <button type="button" onClick={cancel} className="self-start text-ink-3 underline underline-offset-[3px] hover:text-ink">
                Zrušiť
              </button>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              <p className="text-sm text-ink-2">
                Ťahaním nakreslite rámček okolo tváre, alebo na tvár ťuknite. Potom vyberte, kto to je.
              </p>
              <p className="text-xs text-ink-3">
                Bez myši: Tabom prejdite na fotku, Enter vloží rámček, šípky ho posúvajú, Shift a šípky menia veľkosť, Enter potvrdí.
              </p>
              {/* Detekcia na tej istej fotke dá vždy to isté – po úspešnom hľadaní tlačidlo zmizne. */}
              {suggestions === null && (
                <button
                  type="button"
                  disabled={detecting === "loading" || !rect}
                  onClick={findFaces}
                  className="flex min-h-11 items-center gap-2 self-start rounded-control border border-edge-2 px-3 text-sm hover:border-accent disabled:opacity-60"
                >
                  <ScanSearch size={16} aria-hidden="true" />
                  {detecting === "loading" ? "Hľadám tváre…" : "Nájsť tváre"}
                </button>
              )}
              <p aria-live="polite" className="text-[13px] text-ink-3">
                {detecting === "loading" && suggestions === null && "Prvé hľadanie chvíľu trvá – načítava sa rozpoznávanie (len vo vašom prehliadači)."}
                {detecting === "error" && "Hľadanie tvárí sa v tomto prehliadači nepodarilo. Rámčeky nakreslite ručne."}
                {detecting === "idle" &&
                  suggestions !== null &&
                  (openSuggestions.length > 0
                    ? `Navrhnuté tváre: ${openSuggestions.length}. Ťuknite na prerušovaný rámček a vyberte, kto to je.`
                    : "Ďalšie tváre sa nenašli. Chýbajúce nakreslite ručne.")}
              </p>
            </div>
          )}

          {pending ? <p className="text-[13px] text-ink-3">Ukladám…</p> : <FormStatus state={result} />}

          <div className="flex flex-col gap-2">
            <p className="text-xs tracking-[0.08em] text-ink-3 uppercase">Na fotke ({tags.length})</p>
            {tags.length === 0 && <p className="text-sm text-ink-3">Zatiaľ nikto.</p>}
            {tags.map((tag) => (
              <div
                key={tag.key}
                onPointerEnter={() => setSelected(tag.key)}
                onPointerLeave={() => setSelected(null)}
                className={`flex min-h-11 items-center gap-1 rounded-control pl-3 ${selected === tag.key ? "bg-raised" : "bg-panel-deep"}`}
              >
                <span className="min-w-0 flex-1 py-2 text-sm">
                  <span className="block truncate">{tag.name}</span>
                  <span className="block truncate text-xs text-ink-3">
                    {tag.detail}
                    {!tag.box && " · bez polohy"}
                  </span>
                </span>
                <button
                  type="button"
                  disabled={pending}
                  aria-label={`${tag.box ? "Zmeniť polohu" : "Označiť polohu"}: ${tag.name}`}
                  title={tag.box ? "Zmeniť polohu" : "Označiť polohu"}
                  onFocus={() => setSelected(tag.key)}
                  onBlur={() => setSelected(null)}
                  onClick={() => {
                    setDraft(null);
                    setTarget(tag);
                    // Klávesnica pokračuje rovno na fotke (Enter, šípky, Enter).
                    photoRef.current?.focus();
                  }}
                  className={`flex size-10 flex-none items-center justify-center rounded-full hover:text-accent ${tag.box ? "text-ink-3" : "text-accent"}`}
                >
                  {tag.box ? <Crosshair size={16} aria-hidden="true" /> : <ScanFace size={16} aria-hidden="true" />}
                </button>
                <button
                  type="button"
                  // Počas presúvania nemožno odoberať – nová poloha by mierila na zmazané označenie.
                  disabled={pending || target !== null}
                  aria-label={`Odobrať označenie ${tag.name}`}
                  title="Odobrať"
                  onClick={() => save(() => removeTag(mediaId, tag))}
                  className="flex size-10 flex-none items-center justify-center rounded-full text-ink-3 hover:text-ink"
                >
                  <Trash2 size={15} aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        </aside>
      </div>
    </dialog>
  );
}

/** Poznámka k človeku mimo rodokmeňa pre nový rámček. */
function GuestForm({ pending, onSubmit }: { pending: boolean; onSubmit: (label: string) => void }) {
  const [label, setLabel] = useState("");
  return (
    <form
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        onSubmit(label);
      }}
      className="flex flex-col gap-2"
    >
      <label className="text-xs text-ink-3" htmlFor="tag-guest">
        alebo niekto mimo rodokmeňa
      </label>
      <div className="flex gap-2">
        <input
          id="tag-guest"
          value={label}
          maxLength={GUEST_LABEL_MAX}
          onChange={(event) => setLabel(event.target.value)}
          placeholder="napr. suseda z Brezna"
          className="h-11 min-w-0 flex-1 rounded-control border border-edge-2 bg-night px-3 text-sm outline-none focus:border-edge-3"
        />
        <button
          type="submit"
          disabled={pending || label.trim() === ""}
          className="min-h-11 flex-none rounded-control bg-accent px-3 text-sm font-semibold text-night disabled:opacity-60"
        >
          Pridať
        </button>
      </div>
    </form>
  );
}

"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ChevronLeft, ChevronRight, Play, ScanFace, X } from "lucide-react";
import { getTaggablePeople } from "@/app/actions/people";
import { MediaDetailsEditor, SourceText } from "@/components/media-details-editor";
import { TagEditor } from "@/components/photo-tags/tag-editor";
import { TaggedPhoto } from "@/components/photo-tags/tagged-photo";
import { hasPreview, mediaUrl, type MediaItem } from "@/lib/media";
import type { TagView } from "@/lib/photo-tag-views";
import type { SearchItem } from "@/lib/search";
import { useScrollLock, useSwipe } from "../overlay-hooks";
import { ChosenMark, PortraitToggle } from "./portrait-toggle";

const PARAM = "fotka";

function photoHref(id: string | null) {
  const params = new URLSearchParams(window.location.search);
  if (id) params.set(PARAM, id);
  else params.delete(PARAM);
  const query = params.toString();
  return query ? `?${query}` : window.location.pathname;
}

/** Otvorí fotku v lightboxe profilu; odkaz sa dá poslať a tlačidlo Späť ho zavrie. */
export function openPhoto(id: string) {
  window.history.pushState(null, "", photoHref(id));
}

/** `tags` = označenia na fotke (pri videu prázdne). */
type Photo = Pick<MediaItem, "id" | "kind" | "title" | "year" | "place" | "source" | "contentType" | "hasThumb"> & { tags: TagView[] };

type Props = { personId: number; photos: Photo[]; chosenId: string | null };

/** Náhľad do mriežky a pásu: fotka, poster videa s ikonou ▶, alebo len ikona. */
function Thumb({ item, alt, className }: { item: Photo; alt: string; className: string }) {
  return (
    <>
      {hasPreview(item) && (
        // eslint-disable-next-line @next/next/no-img-element -- náhľady cez /api/media
        <img src={mediaUrl(item.id, "thumb")} alt={alt} loading="lazy" className={className} />
      )}
      {item.kind === "video" && (
        <span className="absolute inset-0 flex items-center justify-center text-ink">
          <Play size={22} strokeWidth={1.6} aria-hidden="true" className="drop-shadow" />
        </span>
      )}
    </>
  );
}

/** Všetky fotky a videá osoby cez celú obrazovku, s výberom ilustračného obrázka a označovaním ľudí (len fotka). */
export function PhotoLightbox(props: Props) {
  const openId = useSearchParams().get(PARAM);
  const position = props.photos.findIndex((photo) => photo.id === openId);
  // Otvorená fotka už k osobe nepatrí (odobrali ju z nej, alebo starý odkaz) – lightbox sa zavrie
  // a parameter v URL nesmie ostať, inak by ju Späť / obnovenie stránky „otváralo“ naprázdno.
  const missing = openId !== null && position === -1;
  useEffect(() => {
    if (missing) window.history.replaceState(null, "", photoHref(null));
  }, [missing]);
  if (position === -1) return null;
  return <Viewer {...props} position={position} />;
}

function Viewer({ personId, photos, chosenId, position }: Props & { position: number }) {
  const [editingTags, setEditingTags] = useState(false);
  // Zoznam osôb na označenie sa načíta až pri prvom otvorení editora (nie v payloade každého profilu).
  const [people, setPeople] = useState<SearchItem[] | null>(null);
  const [loadingPeople, setLoadingPeople] = useState<"idle" | "loading" | "error">("idle");
  const openEditor = async () => {
    if (!people) {
      setLoadingPeople("loading");
      try {
        setPeople(await getTaggablePeople());
        setLoadingPeople("idle");
      } catch {
        setLoadingPeople("error");
        return;
      }
    }
    setEditingTags(true);
  };
  const dialogRef = useRef<HTMLDialogElement>(null);
  const activeThumbRef = useRef<HTMLButtonElement>(null);
  const photo = photos[position];
  const show = (index: number) => window.history.replaceState(null, "", photoHref(photos[index].id));
  const previous = position > 0 ? () => show(position - 1) : undefined;
  const next = position < photos.length - 1 ? () => show(position + 1) : undefined;
  const swipe = useSwipe(previous, next);
  useScrollLock();

  useEffect(() => {
    dialogRef.current?.showModal();
  }, []);

  useEffect(() => {
    activeThumbRef.current?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [position]);

  const details = [photo.year, photo.place].filter(Boolean).join(" · ");

  return (
    <dialog
      ref={dialogRef}
      aria-label="Fotky a videá osoby"
      onClose={() => window.history.replaceState(null, "", photoHref(null))}
      onKeyDown={(event) => {
        // Šípky v textovom poli (úprava údajov) posúvajú kurzor a na prehrávači video, nie fotky.
        if (event.target instanceof HTMLVideoElement) return;
        if (event.target instanceof HTMLElement && event.target.matches("input, textarea, select")) return;
        if (event.key === "ArrowLeft") previous?.();
        if (event.key === "ArrowRight") next?.();
      }}
      className="m-0 size-full max-h-none max-w-none bg-night p-0 text-ink backdrop:bg-night"
    >
      <div className="safe-pad flex h-full flex-col gap-3 [--safe-pad:0.75rem] md:gap-4 md:[--safe-pad:1.25rem]">
        <div className="flex items-start justify-between gap-4">
          <div className="flex min-w-0 flex-col gap-0.5">
            <p className="text-xs text-ink-3">
              {position + 1} / {photos.length}
              {details && ` · ${details}`}
            </p>
            <h2 className="truncate font-serif text-[24px] leading-tight md:text-[30px]">{photo.title}</h2>
          </div>
          <div className="flex flex-none items-center gap-2">
            {/* Označiť sa dajú len ľudia na fotke, nie na videu. */}
            {photo.kind !== "video" && (
              <button
                type="button"
                disabled={loadingPeople === "loading"}
                onClick={openEditor}
                className="flex min-h-11 items-center gap-2 rounded-full bg-raised px-3.5 text-sm hover:text-accent disabled:opacity-60"
              >
                <ScanFace size={16} aria-hidden="true" />
                <span className="hidden sm:inline">{loadingPeople === "loading" ? "Načítavam…" : "Označiť na fotke"}</span>
                <span className="sr-only sm:hidden">Označiť ľudí na fotke</span>
              </button>
            )}
            <button
              type="button"
              aria-label="Zavrieť"
              onClick={() => dialogRef.current?.close()}
              className="flex size-11 flex-none items-center justify-center rounded-full bg-raised"
            >
              <X size={18} strokeWidth={1.6} aria-hidden="true" />
            </button>
          </div>
        </div>
        {loadingPeople === "error" && (
          <p role="alert" className="text-[13px] text-[#f3c2c9]">
            Zoznam osôb sa nepodarilo načítať, skúste to znova.
          </p>
        )}
        {editingTags && people && photo.kind !== "video" && (
          <TagEditor
            mediaId={photo.id}
            src={mediaUrl(photo.id)}
            title={photo.title}
            tags={photo.tags}
            people={people}
            onClose={() => setEditingTags(false)}
          />
        )}

        {/* Pri videu by potiahnutie prstom kolidovalo s posúvaním v prehrávači. */}
        <div {...(photo.kind === "video" ? {} : swipe)} className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-card bg-raised">
          {photo.kind === "video" ? (
            <video
              key={photo.id}
              src={mediaUrl(photo.id)}
              poster={photo.hasThumb ? mediaUrl(photo.id, "thumb") : undefined}
              controls
              playsInline
              // S posterom netreba z videa nič, kým ho niekto nespustí (každý bajt je prenos z úložiska).
              preload={photo.hasThumb ? "none" : "metadata"}
              className="size-full object-contain"
            />
          ) : (
            <TaggedPhoto key={photo.id} src={mediaUrl(photo.id)} alt={photo.title} tags={photo.tags} className="size-full" imgClassName="size-full" />
          )}
          {previous && (
            <button type="button" aria-label="Predchádzajúca fotka" onClick={previous} className="absolute top-1/2 left-2 flex size-11 -translate-y-1/2 items-center justify-center rounded-full bg-night/70">
              <ChevronLeft size={20} aria-hidden="true" />
            </button>
          )}
          {next && (
            <button type="button" aria-label="Ďalšia fotka" onClick={next} className="absolute top-1/2 right-2 flex size-11 -translate-y-1/2 items-center justify-center rounded-full bg-night/70">
              <ChevronRight size={20} aria-hidden="true" />
            </button>
          )}
          {photo.kind !== "video" && (
            <div className="absolute bottom-3 left-3">
              <PortraitToggle personId={personId} mediaId={photo.id} chosenId={chosenId} />
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <MediaDetailsEditor key={photo.id} item={photo} />
          {photo.source && (
            <p className="min-w-0 text-[13px] text-ink-2">
              <span className="text-ink-3">Zdroj: </span>
              <SourceText source={photo.source} />
            </p>
          )}
        </div>

        <div className="flex items-center justify-between gap-3">
          <div className="no-scrollbar flex min-w-0 flex-1 gap-2 overflow-x-auto p-0.5">
            {photos.map((item, index) => (
              <button
                key={item.id}
                ref={index === position ? activeThumbRef : undefined}
                type="button"
                aria-label={`${item.kind === "video" ? "Video" : "Fotka"} ${index + 1}${item.id === chosenId ? " (ilustračná)" : ""}`}
                aria-current={index === position}
                onClick={() => show(index)}
                className={`relative size-14 flex-none overflow-hidden rounded-control bg-edge md:size-16 ${index === position ? "outline-2 outline-accent" : "opacity-70 hover:opacity-100"}`}
              >
                <Thumb item={item} alt="" className="size-full object-cover" />
                {item.id === chosenId && <ChosenMark />}
              </button>
            ))}
          </div>
          <Link
            href={`/galeria?osoba=${personId}&foto=${photo.id}`}
            className="flex-none text-sm text-ink-2 underline underline-offset-[3px] hover:text-ink"
          >
            Otvoriť v galérii
          </Link>
        </div>
      </div>
    </dialog>
  );
}

/** Mriežka náhľadov v sekcii Fotky a videá; klik otvorí lightbox namiesto galérie. */
export function PhotoThumbs({ photos }: { photos: Photo[] }) {
  return (
    <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
      {photos.map((photo) => (
        <button
          key={photo.id}
          type="button"
          onClick={() => openPhoto(photo.id)}
          aria-label={photo.kind === "video" ? `Video: ${photo.title}` : undefined}
          className="relative aspect-square cursor-zoom-in overflow-hidden rounded-control bg-edge"
        >
          <Thumb item={photo} alt={photo.kind === "video" ? "" : photo.title} className="size-full object-cover" />
        </button>
      ))}
    </div>
  );
}

"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Play, Upload, X } from "lucide-react";
import { Avatar } from "@/components/avatar";
import { useScrollLock, useSwipe } from "@/components/overlay-hooks";
import { MediaDetailsEditor, SourceText } from "@/components/media-details-editor";
import { OnPhotoList } from "@/components/photo-tags/on-photo-list";
import { TagEditor } from "@/components/photo-tags/tag-editor";
import { TaggedPhoto } from "@/components/photo-tags/tagged-photo";
import { PersonPicker } from "@/components/person-picker";
import { UploadDialog } from "@/components/upload-dialog";
import { indexFamily, type FamilyGraph } from "@/lib/family";
import { albumName, hasPreview, isImage, mediaUrl, type MediaItem } from "@/lib/media";
import { displayName, firstName, initials } from "@/lib/people";
import { mediaCountLabel } from "@/lib/person-facts";
import { tagViews } from "@/lib/photo-tag-views";
import type { PhotoTag } from "@/lib/photo-tags";
import { plural } from "@/lib/text";
import type { SearchItem } from "@/lib/search";

type Props = {
  graph: FamilyGraph;
  media: MediaItem[];
  tags: Record<string, PhotoTag[]>;
  viewerId: number;
  people: SearchItem[];
  initialPerson: number | null;
  initialPhoto: string | null;
  openUpload: boolean;
};

const EMPTY_TAGS: PhotoTag[] = [];

const albumCount = (count: number) => plural(count, "album", "albumy", "albumov");

export function Gallery({ graph, media, tags, viewerId, people, initialPerson, initialPhoto, openUpload }: Props) {
  const index = useMemo(() => indexFamily(graph), [graph]);
  const [album, setAlbum] = useState<string | null>(null);
  const [personId, setPersonId] = useState<number | null>(initialPerson);
  const [openId, setOpenId] = useState<string | null>(initialPhoto);
  const [uploading, setUploading] = useState(openUpload);

  const { albums, photoTotal, videoTotal } = useMemo(() => {
    const counts = new Map<string, number>();
    let photoTotal = 0;
    let videoTotal = 0;
    for (const item of media) {
      counts.set(albumName(item.folder), (counts.get(albumName(item.folder)) ?? 0) + 1);
      if (item.kind === "photo") photoTotal++;
      if (item.kind === "video") videoTotal++;
    }
    return { albums: [...counts].sort((left, right) => right[1] - left[1]), photoTotal, videoTotal };
  }, [media]);

  const visible = media.filter(
    (item) => (album === null || albumName(item.folder) === album) && (personId === null || item.people.includes(personId)),
  );

  // Ľudia, ktorí sú na nejakej fotke či videu (rad tvárí na mobile), najčastejší prví.
  const faces = useMemo(() => {
    const counts = new Map<number, number>();
    for (const item of media) for (const id of item.people) counts.set(id, (counts.get(id) ?? 0) + 1);
    return [...counts].sort((left, right) => right[1] - left[1]).map(([id]) => id);
  }, [media]);

  const open = openId ? media.find((item) => item.id === openId) : undefined;
  const openPosition = open ? visible.indexOf(open) : -1;

  // Fotka a filter v URL, aby sa dal poslať odkaz.
  useEffect(() => {
    const params = new URLSearchParams();
    if (personId !== null) params.set("osoba", String(personId));
    if (openId) params.set("foto", openId);
    const query = params.toString();
    window.history.replaceState(null, "", query ? `?${query}` : window.location.pathname);
  }, [personId, openId]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      // Pri písaní či v otvorenom formulári (rok a miesto) šípky ani Escape nesmú prepnúť fotku a zahodiť vstup.
      // Pri písaní či v otvorenom formulári (napr. úprava údajov) šípky ani Escape nesmú prepnúť fotku a zahodiť vstup.
      // Prehrávač videa a otvorený modálny dialóg (editor označení) si klávesy riešia samy.
      if (
        (event.target instanceof Element && event.target.closest("input, textarea, select, form")) ||
        event.target instanceof HTMLVideoElement ||
        document.querySelector("dialog:modal")
      )
        return;
      if (event.key === "Escape") setOpenId(null);
      if (event.key === "ArrowRight" && openPosition < visible.length - 1) setOpenId(visible[openPosition + 1].id);
      if (event.key === "ArrowLeft" && openPosition > 0) setOpenId(visible[openPosition - 1].id);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, openPosition, visible]);

  const caption = (item: MediaItem) => {
    const names = item.people.map((id) => index.byId.get(id)).filter((person) => person !== undefined);
    if (names.length === 0) return "Bez označenia";
    if (names.length <= 2) return names.map((person) => (names.length === 1 ? displayName(person) : firstName(person))).join(" a ");
    return `${names.slice(0, 2).map(firstName).join(", ")} a ďalší`;
  };

  const personFilter = personId !== null ? index.byId.get(personId) : undefined;

  return (
    <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-6 px-4 py-6 md:px-6 md:py-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <p className="text-xs tracking-[0.08em] text-ink-3 uppercase">
            {mediaCountLabel(photoTotal, videoTotal)} · {albumCount(albums.length)}
          </p>
          <h1 className="font-serif text-[44px] leading-none md:text-[56px]">Fotky a videá</h1>
        </div>
        <div className="flex w-full flex-wrap items-center gap-3 md:w-auto">
          <div className="min-w-0 flex-1 md:w-72 md:flex-none">
            {personFilter ? (
              <button
                type="button"
                onClick={() => setPersonId(null)}
                className="flex h-11 w-full items-center justify-between gap-2 rounded-control border border-accent bg-panel px-3 text-sm"
              >
                <span className="truncate">Na fotkách a videách: {displayName(personFilter)}</span>
                <X size={16} aria-label="Zrušiť filter" />
              </button>
            ) : (
              <PersonPicker items={people} onPick={(item) => setPersonId(item.id)} placeholder="Hľadať osobu" />
            )}
          </div>
          <button
            type="button"
            onClick={() => setUploading(true)}
            aria-label="Nahrať fotky a videá"
            className="flex min-h-11 items-center gap-2 rounded-control bg-accent px-4 text-sm font-semibold text-night hover:bg-[#f0bd5e]"
          >
            <Upload size={16} strokeWidth={1.8} aria-hidden="true" />
            {/* Na mobile krátko, aby sa vedľa zmestilo pole hľadania. */}
            <span className="md:hidden">Nahrať</span>
            <span className="hidden md:inline">Nahrať fotky a videá</span>
          </button>
        </div>
      </div>

      <div role="group" aria-label="Albumy" className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:flex-wrap md:px-0">
        {[["Všetky", media.length] as [string, number], ...albums].map(([name, count]) => {
          const pressed = name === "Všetky" ? album === null : album === name;
          return (
            <button
              key={name}
              type="button"
              aria-pressed={pressed}
              onClick={() => setAlbum(name === "Všetky" ? null : name)}
              className={`min-h-10 flex-none rounded-full px-3.5 text-[13px] ${
                pressed ? "bg-ink font-medium text-night" : "border border-edge-2 text-ink-2 hover:text-ink"
              }`}
            >
              {name} <span className={pressed ? "text-night/60" : "text-ink-3"}>{count}</span>
            </button>
          );
        })}
      </div>

      {faces.length > 0 && (
        <div className="flex flex-col gap-2 md:hidden">
          <p className="text-xs tracking-[0.08em] text-ink-3 uppercase">Ľudia na fotkách a videách</p>
          <div className="no-scrollbar -mx-4 flex gap-3 overflow-x-auto px-4">
            {faces.slice(0, 20).map((id) => {
              const person = index.byId.get(id)!;
              return (
                <button key={id} type="button" onClick={() => setPersonId(personId === id ? null : id)} className="flex w-[60px] flex-none flex-col items-center gap-1 text-xs">
                  <span className={`rounded-full border-2 p-0.5 ${personId === id ? "border-accent" : "border-edge-2"}`}>
                    <Avatar initials={initials(person)} portraitId={person.portraitId} size={52} />
                  </span>
                  <span className="w-full truncate text-center">{firstName(person)}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className={`grid gap-6 ${open ? "lg:grid-cols-[minmax(0,1fr)_380px]" : ""}`}>
        <section aria-label="Fotky a videá">
          {visible.length === 0 ? (
            <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-edge-3 px-6 py-16 text-center">
              <p className="font-serif text-2xl">Zatiaľ tu nie sú žiadne fotky ani videá</p>
              <p className="max-w-md text-sm text-ink-3">
                {personFilter ? `${displayName(personFilter)} ešte nie je označený na žiadnej fotke ani videu.` : "Nahrajte prvé fotky a videá z rodinného albumu."}
              </p>
              <button type="button" onClick={() => setUploading(true)} className="min-h-11 rounded-control border border-edge-2 px-4 text-sm">
                Nahrať fotky a videá
              </button>
            </div>
          ) : (
            <div className="columns-2 gap-3 sm:columns-3 xl:columns-4">
              {visible.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-label={`${item.kind === "video" ? "Video" : "Fotka"}: ${caption(item)}`}
                  aria-pressed={item.id === openId}
                  onClick={() => setOpenId(item.id)}
                  className={`group relative mb-3 block w-full break-inside-avoid overflow-hidden rounded-card bg-raised ${
                    item.id === openId ? "outline-2 outline-offset-2 outline-accent" : ""
                  }`}
                >
                  {hasPreview(item) ? (
                    // eslint-disable-next-line @next/next/no-img-element -- náhľady cez /api/media
                    <img src={mediaUrl(item.id, "thumb")} alt="" loading="lazy" className="block w-full" />
                  ) : (
                    // Na mobile je popis stále viditeľný – ikona sedí nad ním, aby ju neprekryl.
                    <span className="relative flex aspect-[4/3] items-start justify-center bg-edge pt-[14%] text-ink-2 md:items-center md:pt-0">
                      <span className="relative flex size-12 items-center justify-center rounded-full bg-night/60">
                        <Play size={22} strokeWidth={1.6} className="translate-x-px" aria-hidden="true" />
                      </span>
                    </span>
                  )}
                  {item.kind === "video" && item.hasThumb && (
                    <span className="absolute top-2 left-2 flex size-9 items-center justify-center rounded-full bg-night/70">
                      <Play size={16} strokeWidth={1.8} aria-hidden="true" />
                    </span>
                  )}
                  <span className="absolute inset-x-0 bottom-0 flex flex-col items-start bg-night/85 px-3 py-2 text-left opacity-100 md:opacity-0 md:transition-opacity md:duration-200 md:group-hover:opacity-100 md:group-focus-visible:opacity-100">
                    <span className="font-serif text-base leading-tight">{caption(item)}</span>
                    <span className="text-[11px] text-ink-3">{albumName(item.folder)}</span>
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>

        {open && (
          <Lightbox
            key={open.id}
            item={open}
            tags={tags[open.id] ?? EMPTY_TAGS}
            index={index}
            viewerId={viewerId}
            people={people}
            caption={caption(open)}
            position={openPosition}
            total={visible.length}
            albumTotal={media.filter((item) => albumName(item.folder) === albumName(open.folder)).length}
            onPrevious={openPosition > 0 ? () => setOpenId(visible[openPosition - 1].id) : undefined}
            onNext={openPosition >= 0 && openPosition < visible.length - 1 ? () => setOpenId(visible[openPosition + 1].id) : undefined}
            onClose={() => setOpenId(null)}
          />
        )}
      </div>

      {uploading && (
        <UploadDialog
          kind="photo"
          people={people}
          albums={albums.map(([name]) => name).filter((name) => name !== "Ostatné")}
          defaultPeople={personId !== null ? [personId] : []}
          portraitPersonId={personId ?? undefined}
          onClose={() => setUploading(false)}
        />
      )}
    </div>
  );
}

function Lightbox({
  item,
  tags,
  index,
  viewerId,
  people,
  caption,
  position,
  total,
  albumTotal,
  onPrevious,
  onNext,
  onClose,
}: {
  item: MediaItem;
  tags: PhotoTag[];
  index: ReturnType<typeof indexFamily>;
  viewerId: number;
  people: SearchItem[];
  caption: string;
  position: number;
  total: number;
  albumTotal: number;
  onPrevious?: () => void;
  onNext?: () => void;
  onClose: () => void;
}) {
  const views = useMemo(() => tagViews(tags, index, viewerId), [tags, index, viewerId]);
  // Myš nad tvárou zvýrazní riadok v zozname a naopak (dva stavy, aby sa navzájom neprepisovali).
  const [photoHighlight, setPhotoHighlight] = useState<string | null>(null);
  const [listHighlight, setListHighlight] = useState<string | null>(null);
  const [editingTags, setEditingTags] = useState(false);

  const image = isImage(item);
  // Pod lg prekrýva lightbox celú obrazovku – stránka pod ním sa nemá posúvať.
  useScrollLock(true, "(max-width: 1023px)");
  // Pri videu by potiahnutie prstom kolidovalo s posúvaním v prehrávači.
  const swipe = useSwipe(onPrevious, onNext);
  // Pri videu šípky hore, aby neprekrývali ovládanie prehrávača.
  const arrowY = image ? "top-1/2 -translate-y-1/2" : "top-2";

  return (
    <aside
      aria-label={item.kind === "video" ? "Otvorené video" : "Otvorená fotka"}
      className="safe-pad fixed inset-0 z-40 flex flex-col gap-4 overflow-y-auto overscroll-contain bg-night lg:sticky lg:top-6 lg:z-0 lg:max-h-[calc(100dvh-48px)] lg:self-start lg:rounded-panel lg:border lg:border-edge-2 lg:bg-panel"
    >
      <div {...(image ? swipe : {})} className="relative flex min-h-[280px] flex-none items-center justify-center overflow-hidden rounded-card bg-raised">
        {image ? (
          <TaggedPhoto
            src={mediaUrl(item.id)}
            alt={caption}
            tags={views}
            className="w-full"
            imgClassName="max-h-[60dvh] w-full"
            highlighted={listHighlight}
            onHighlight={setPhotoHighlight}
          />
        ) : (
          <video
            src={mediaUrl(item.id)}
            poster={item.hasThumb ? mediaUrl(item.id, "thumb") : undefined}
            controls
            playsInline
            // S posterom netreba z videa nič, kým ho niekto nespustí (každý bajt je prenos z úložiska).
            preload={item.hasThumb ? "none" : "metadata"}
            className="max-h-[60dvh] w-full"
          />
        )}
        <button
          type="button"
          aria-label={item.kind === "video" ? "Zavrieť video" : "Zavrieť fotku"}
          onClick={onClose}
          className="absolute top-2 right-2 flex size-11 items-center justify-center rounded-full bg-night/70"
        >
          <X size={18} strokeWidth={1.6} aria-hidden="true" />
        </button>
        {onPrevious && (
          <button type="button" aria-label="Predchádzajúca fotka" onClick={onPrevious} className={`absolute left-2 flex size-11 items-center justify-center rounded-full bg-night/70 ${arrowY}`}>
            <ChevronLeft size={20} aria-hidden="true" />
          </button>
        )}
        {onNext && (
          <button
            type="button"
            aria-label="Ďalšia fotka"
            onClick={onNext}
            className={`absolute flex size-11 items-center justify-center rounded-full bg-night/70 ${arrowY} ${image ? "right-2" : "right-15"}`}
          >
            <ChevronRight size={20} aria-hidden="true" />
          </button>
        )}
      </div>
      {image && (onPrevious || onNext) && <p className="-mt-2 text-center text-xs text-ink-3 lg:hidden">Potiahnutím prstom do strán prejdete na ďalšiu fotku.</p>}

      <div className="flex flex-col gap-1">
        <p className="text-xs text-ink-3">
          Album {albumName(item.folder)} · {position + 1} z {total}
          {albumTotal !== total ? ` (v albume ${albumTotal})` : ""}
        </p>
        <h2 className="font-serif text-[30px] leading-[1.05]">{caption}</h2>
      </div>

      <OnPhotoList
        heading={item.kind === "video" ? "Na videu" : "Na fotke"}
        mediaId={item.id}
        tags={views}
        people={people}
        highlighted={photoHighlight ?? listHighlight}
        onHighlight={setListHighlight}
        onOpenEditor={isImage(item) ? () => setEditingTags(true) : undefined}
      />
      {editingTags && (
        <TagEditor mediaId={item.id} src={mediaUrl(item.id)} title={caption} tags={views} people={people} onClose={() => setEditingTags(false)} />
      )}

      <dl className="grid grid-cols-[80px_minmax(0,1fr)] gap-x-3 gap-y-2 text-[13px]">
        <dt className="text-ink-3">Rok</dt>
        <dd className={item.year ? "" : "text-muted italic"}>{item.year ?? "doplniť"}</dd>
        <dt className="text-ink-3">Miesto</dt>
        <dd className={item.place ? "" : "text-muted italic"}>{item.place ?? "doplniť"}</dd>
        <dt className="text-ink-3">Zdroj</dt>
        <dd className={item.source ? "" : "text-muted italic"}>{item.source ? <SourceText source={item.source} /> : "doplniť"}</dd>
        <dt className="text-ink-3">Pôvod</dt>
        <dd>{item.fromDrive ? "Google Drive" : "nahrané v rodokmeni"}</dd>
      </dl>
      <MediaDetailsEditor item={item} />
    </aside>
  );
}

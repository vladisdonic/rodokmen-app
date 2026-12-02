"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Tags } from "lucide-react";
import { placedTags, type TagView } from "@/lib/photo-tag-views";
import { tooltipAlign, tooltipSide, type Box } from "@/lib/photo-tags";
import { boxStyle, useImageRect } from "./use-image-rect";

type Props = {
  src: string;
  alt: string;
  tags: TagView[];
  /** Triedy obalu (rozmery v rodičovi) a obrázka (napr. `max-h-[60dvh] w-full`). */
  className?: string;
  imgClassName?: string;
  /** Označenie zvýraznené zvonka (riadok v zozname „Na fotke“). */
  highlighted?: string | null;
  /** Hlási, nad ktorým rámčekom je myš / fokus / ťuknutie, aby sa zvýraznil riadok v zozname. */
  onHighlight?: (key: string | null) => void;
};

/** Ktorá tvár je pripnutá ťuknutím, pod myšou a vo fokuse klávesnice (v tomto poradí priority). */
type Pointing = { pinned: string | null; hovered: string | null; focused: string | null };
const NOBODY: Pointing = { pinned: null, hovered: null, focused: null };
const pointed = (state: Pointing) => state.pinned ?? state.hovered ?? state.focused;

/**
 * Fotka s označenými tvárami: rámčeky sa ukážu pri prejdení myšou nad fotkou, nad tvárou tooltip
 * s menom a odkazom na profil. Na dotyk prvé ťuknutie ukáže meno, druhé otvorí profil; prepínač
 * „Mená“ ukáže mená všetkých naraz. Tab prechádza tvárami zľava doprava.
 */
export function TaggedPhoto({ src, alt, tags, className = "", imgClassName = "", highlighted = null, onHighlight }: Props) {
  const { imgRef, rect, measure } = useImageRect();
  const [pointing, setPointing] = useState(NOBODY);
  const [showNames, setShowNames] = useState(false);
  const pointerType = useRef("mouse");
  const wrapperRef = useRef<HTMLDivElement>(null);
  const faces = placedTags(tags);
  const active = pointed(pointing) ?? highlighted;

  const update = (change: (current: Pointing) => Pointing) => {
    const next = change(pointing);
    setPointing(next);
    onHighlight?.(pointed(next));
  };
  const unless = (key: string, field: keyof Pointing) => (current: Pointing) =>
    current[field] === key ? { ...current, [field]: null } : current;

  // Pripnuté meno (dotyk) zavrie ťuknutie kamkoľvek mimo tvárí, aj mimo fotky, a Escape – ten sa
  // spotrebuje, aby zároveň nezavrel lightbox.
  const pinned = pointing.pinned;
  useEffect(() => {
    if (!pinned) return;
    const unpin = () => {
      const next = { ...pointing, pinned: null };
      setPointing(next);
      onHighlight?.(pointed(next));
    };
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Element;
      if (!wrapperRef.current?.contains(target) || !target.closest("[data-face]")) unpin();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      unpin();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, [pinned, pointing, onHighlight]);

  return (
    <div ref={wrapperRef} className={`group/photo relative isolate ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- súkromné fotky cez /api/media */}
      <img ref={imgRef} src={src} alt={alt} onLoad={measure} className={`block object-contain ${imgClassName}`} />
      {rect && faces.length > 0 && (
        <div role="group" aria-label="Označené osoby na fotke" className="pointer-events-none absolute" style={rect}>
          {faces.map((tag) => {
            const isActive = tag.key === active;
            const common = {
              "data-face": "",
              "aria-label": `${tag.name}, ${tag.detail}`,
              style: boxStyle(tag.box),
              className: `pointer-events-auto absolute rounded-[6px] border-2 outline-none motion-safe:transition-[border-color,box-shadow] motion-safe:duration-150 ${
                isActive
                  ? "z-10 border-accent shadow-[0_0_0_9999px_rgb(7_10_21/0.38)]"
                  : showNames
                    ? "border-ink/70"
                    : "border-transparent group-hover/photo:border-ink/45 focus-visible:border-accent"
              }`,
              onPointerDown: (event: React.PointerEvent) => {
                pointerType.current = event.pointerType;
              },
              onPointerEnter: (event: React.PointerEvent) => {
                if (event.pointerType === "mouse") update((current) => ({ ...current, hovered: tag.key }));
              },
              onPointerLeave: (event: React.PointerEvent) => {
                if (event.pointerType === "mouse") update(unless(tag.key, "hovered"));
              },
              onFocus: (event: React.FocusEvent<HTMLElement>) => {
                if (event.currentTarget.matches(":focus-visible")) update((current) => ({ ...current, focused: tag.key }));
              },
              onBlur: () => update(unless(tag.key, "focused")),
            };
            const label = (isActive || showNames) && <FaceLabel tag={tag} full={isActive} />;
            return tag.href ? (
              <Link
                key={tag.key}
                href={tag.href}
                {...common}
                onClick={(event) => {
                  // Dotyk: prvé ťuknutie len ukáže meno, profil otvorí až druhé. Enter z klávesnice
                  // (detail 0) otvára profil hneď, aj keď sa predtým ťukalo.
                  const touch = pointerType.current !== "mouse" && event.detail !== 0;
                  if (touch && pinned !== tag.key) {
                    event.preventDefault();
                    update((current) => ({ ...current, pinned: tag.key }));
                  }
                }}
              >
                {label}
              </Link>
            ) : (
              <span
                key={tag.key}
                tabIndex={0}
                role="img"
                {...common}
                onClick={() => update((current) => ({ ...current, pinned: current.pinned === tag.key ? null : tag.key }))}
              >
                {label}
              </span>
            );
          })}
        </div>
      )}
      {faces.length > 0 && (
        <button
          type="button"
          aria-pressed={showNames}
          onClick={() => setShowNames((value) => !value)}
          className={`absolute right-3 bottom-3 z-20 flex min-h-9 items-center gap-1.5 rounded-full px-3 text-xs ${
            showNames ? "bg-ink text-night" : "bg-night/70 text-ink hover:text-accent"
          }`}
        >
          <Tags size={14} strokeWidth={1.8} aria-hidden="true" />
          Mená
        </button>
      )}
    </div>
  );
}

/**
 * Meno pod tvárou (nad ňou pri spodnom okraji, vnútri rámčeka pri tvári cez celú fotku);
 * `full` = aj vzťah a odkaz na profil.
 */
export function FaceLabel({ tag, full }: { tag: Pick<TagView, "name" | "detail" | "href"> & { box: Box }; full: boolean }) {
  const side = tooltipSide(tag.box);
  const align = side === "inside" ? "center" : tooltipAlign(tag.box);
  return (
    <span
      aria-hidden="true"
      className={`pointer-events-none absolute z-20 flex max-w-[min(260px,70vw)] flex-col rounded-[10px] bg-night/90 text-left whitespace-nowrap shadow-lg shadow-black/40 ${
        side === "below" ? "top-full mt-1.5" : side === "above" ? "bottom-full mb-1.5" : "bottom-1.5"
      } ${align === "start" ? "left-0" : align === "end" ? "right-0" : "left-1/2 -translate-x-1/2"} ${
        full ? "gap-0.5 px-3 py-2" : "px-2 py-0.5"
      }`}
    >
      <span className={`truncate font-serif leading-tight text-ink ${full ? "text-base" : "text-[13px]"}`}>{tag.name}</span>
      {full && (
        <span className="flex items-center gap-2 text-xs text-ink-3">
          <span className="truncate">{tag.detail}</span>
          {tag.href && <span className="flex-none text-accent">Profil ›</span>}
        </span>
      )}
    </span>
  );
}

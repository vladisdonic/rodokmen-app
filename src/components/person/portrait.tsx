"use client";

import { useState, ViewTransition } from "react";
import { mediaUrl } from "@/lib/media";
import { openPhoto } from "./photo-lightbox";
import { ChosenMark, PortraitToggle } from "./portrait-toggle";

const VISIBLE_THUMBS = 4;

/**
 * Veľký portrét s pásom náhľadov; prvok `portrait-<id>` plynulo nadviaže na panel v súhvezdí.
 * `photoIds` začínajú ilustračným obrázkom, `chosenId` je ručne vybraný (inak automatický).
 * Klik na fotku otvorí všetky fotky v lightboxe.
 */
export function Portrait({
  personId,
  initials,
  photoIds,
  chosenId,
}: {
  personId: number;
  initials: string;
  photoIds: string[];
  chosenId: string | null;
}) {
  // Podľa id, nie pozície – po zmene ilustračného obrázka sa fotky preusporiadajú.
  const [currentId, setCurrentId] = useState(photoIds[0]);
  // Nový ilustračný obrázok (napr. z lightboxu) sa hneď ukáže ako veľká fotka.
  const [firstId, setFirstId] = useState(photoIds[0]);
  if (firstId !== photoIds[0]) {
    setFirstId(photoIds[0]);
    setCurrentId(photoIds[0]);
  }
  const photo = currentId && photoIds.includes(currentId) ? currentId : photoIds[0];
  const current = photo ? photoIds.indexOf(photo) : 0;
  const rest = photoIds.length - VISIBLE_THUMBS;

  const thumbClass = (id: string) => (id === photo ? "outline-2 outline-accent" : "");

  return (
    <div className="flex flex-col gap-3">
      <ViewTransition name={`portrait-${personId}`} share="morph" default="none">
        <div className="relative flex h-[260px] items-center justify-center overflow-hidden rounded-[20px] bg-raised md:h-[420px] md:rounded-3xl lg:h-[500px]">
          <svg className="absolute inset-0 size-full" viewBox="0 0 460 500" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
            <g fill="#F2EAD8" opacity="0.3">
              <circle cx="40" cy="60" r="1.2" />
              <circle cx="400" cy="80" r="1" />
              <circle cx="300" cy="420" r="1.3" />
              <circle cx="90" cy="380" r="1" />
              <circle cx="230" cy="40" r="0.8" />
            </g>
          </svg>
          {photo ? (
            <button type="button" aria-label="Zobraziť všetky fotky" onClick={() => openPhoto(photo)} className="absolute inset-0 size-full cursor-zoom-in">
              {/* eslint-disable-next-line @next/next/no-img-element -- súkromné fotky cez /api/media */}
              <img src={mediaUrl(photo)} alt="" className="size-full object-cover" />
            </button>
          ) : (
            <span className="relative font-serif text-[96px] text-portrait md:text-[140px]">{initials}</span>
          )}
          {photo && (
            <div className="absolute bottom-3 left-3">
              <PortraitToggle personId={personId} mediaId={photo} chosenId={chosenId} />
            </div>
          )}
          {photoIds.length > 1 && (
            <span className="pointer-events-none absolute right-3 bottom-3 rounded-full bg-night/70 px-2.5 py-1 text-xs text-ink">
              {current + 1} / {photoIds.length}
            </span>
          )}
        </div>
      </ViewTransition>
      {photoIds.length > 1 && (
        <div className="hidden grid-cols-5 gap-2 md:grid">
          {photoIds.slice(0, VISIBLE_THUMBS).map((id, position) => (
            <button
              key={id}
              type="button"
              aria-label={`Fotka ${position + 1}${id === chosenId ? " (ilustračná)" : ""}`}
              aria-pressed={id === photo}
              onClick={() => setCurrentId(id)}
              className={`relative h-[72px] overflow-hidden rounded-control bg-edge ${thumbClass(id)}`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- náhľady cez /api/media */}
              <img src={mediaUrl(id, "thumb")} alt="" loading="lazy" className="size-full object-cover" />
              {id === chosenId && <ChosenMark />}
            </button>
          ))}
          {rest > 0 && (
            <button
              type="button"
              aria-label={`Zobraziť ďalších ${rest} fotiek`}
              onClick={() => openPhoto(photoIds[VISIBLE_THUMBS])}
              className="flex h-[72px] items-center justify-center rounded-control border border-edge-2 bg-panel text-[13px] text-ink-2 hover:text-ink"
            >
              +{rest}
            </button>
          )}
        </div>
      )}
      {photoIds.length > 1 && (
        <div className="flex gap-2 overflow-x-auto md:hidden">
          {photoIds.map((id, position) => (
            <button
              key={id}
              type="button"
              aria-label={`Fotka ${position + 1}${id === chosenId ? " (ilustračná)" : ""}`}
              aria-pressed={id === photo}
              onClick={() => setCurrentId(id)}
              className={`relative size-14 flex-none overflow-hidden rounded-control ${thumbClass(id)}`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- náhľady cez /api/media */}
              <img src={mediaUrl(id, "thumb")} alt="" loading="lazy" className="size-full object-cover" />
              {id === chosenId && <ChosenMark />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

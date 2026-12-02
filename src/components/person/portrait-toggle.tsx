"use client";

import { useState, useTransition } from "react";
import { Star, X } from "lucide-react";
import { setPortrait } from "@/app/actions/edits";

/** Nastavenie fotky ako ilustračného obrázka, alebo štítok s možnosťou výber zrušiť. */
export function PortraitToggle({ personId, mediaId, chosenId }: { personId: number; mediaId: string; chosenId: string | null }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const choose = (id: string | null) =>
    startTransition(async () => {
      const result = await setPortrait(personId, id);
      setError(result.ok ? null : result.error);
    });

  return (
    <div className="flex flex-col items-start gap-1.5">
      <div className="flex flex-wrap items-center gap-2">
        {mediaId === chosenId ? (
          <>
            <span className="flex min-h-9 items-center gap-1.5 rounded-full bg-night/70 px-3 text-xs text-accent">
              <Star size={13} fill="currentColor" strokeWidth={0} aria-hidden="true" /> Ilustračný obrázok
            </span>
            <button
              type="button"
              disabled={pending}
              onClick={() => choose(null)}
              aria-label="Zrušiť výber ilustračného obrázka"
              className="flex size-9 items-center justify-center rounded-full bg-night/70 text-ink disabled:opacity-60"
            >
              <X size={14} strokeWidth={1.8} aria-hidden="true" />
            </button>
          </>
        ) : (
          <button
            type="button"
            disabled={pending}
            onClick={() => choose(mediaId)}
            className="flex min-h-9 items-center gap-1.5 rounded-full bg-night/70 px-3 text-xs text-ink hover:text-accent disabled:opacity-60"
          >
            <Star size={13} strokeWidth={1.8} aria-hidden="true" />
            {pending ? "Ukladám…" : "Nastaviť ako ilustračný"}
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="rounded-control bg-night/80 px-2 py-1 text-[13px] text-[#f3c2c9]">
          {error}
        </p>
      )}
    </div>
  );
}

/** Hviezdička na náhľade ilustračného obrázka. */
export function ChosenMark() {
  return (
    <span className="absolute top-1 right-1 flex size-5 items-center justify-center rounded-full bg-night/70 text-accent" aria-hidden="true">
      <Star size={11} fill="currentColor" strokeWidth={0} />
    </span>
  );
}

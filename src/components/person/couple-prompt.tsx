"use client";

import { useActionState, useEffect, useState } from "react";
import { Heart } from "lucide-react";
import { linkRelative, type ActionResult } from "@/app/actions/edits";

export type CouplePair = { a: number; b: number; question: string; context: string };

const dismissKey = (pair: CouplePair) => `rodokmen_nie_par_${Math.min(pair.a, pair.b)}_${Math.max(pair.a, pair.b)}`;

/**
 * Rodičia so spoločným dieťaťom, ktorí nie sú zapísaní ako pár – jedným ťuknutím ich spojí.
 * „Nie sú pár“ si pamätá len tento prehliadač (nič neukladá do rodokmeňa).
 */
export function CouplePrompt({ pair }: { pair: CouplePair }) {
  const [dismissed, setDismissed] = useState(false);
  useEffect(() => {
    try {
      // Načítanie po hydratácii – localStorage na serveri nie je.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (localStorage.getItem(dismissKey(pair)) === "1") setDismissed(true);
    } catch {}
  }, [pair]);
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(
    (previous, formData) => linkRelative(pair.a, previous, formData),
    null,
  );

  if (dismissed || state?.ok) return null;

  const dismiss = () => {
    setDismissed(true);
    try {
      localStorage.setItem(dismissKey(pair), "1");
    } catch {}
  };

  const button = "min-h-10 rounded-control border border-edge-2 px-3.5 text-sm hover:border-edge-3 disabled:opacity-60";
  return (
    <form action={action} className="flex flex-col gap-3 rounded-card border border-spouse/40 bg-panel-deep px-4 py-3.5 md:flex-row md:items-center">
      <input type="hidden" name="relation" value="partner" />
      <input type="hidden" name="existing" value={pair.b} />
      <span className="flex min-w-0 flex-1 items-start gap-3">
        <Heart size={18} strokeWidth={1.6} className="mt-0.5 shrink-0 text-spouse" aria-hidden="true" />
        <span className="flex flex-col gap-0.5">
          <span className="text-[15px]">{pair.question}</span>
          <span className="text-xs text-ink-3">{pair.context}</span>
          {state && !state.ok && <span role="alert" className="text-xs text-[#f3c2c9]">{state.error}</span>}
        </span>
      </span>
      <span className="flex flex-wrap gap-2">
        <button type="submit" name="kind" value="marriage" disabled={pending} className={`${button} border-spouse/60 text-spouse`}>
          Manželia
        </button>
        <button type="submit" name="kind" value="partner" disabled={pending} className={button}>
          Partneri
        </button>
        <button type="button" onClick={dismiss} disabled={pending} className={`${button} border-transparent text-ink-3`}>
          Nie sú pár
        </button>
      </span>
    </form>
  );
}

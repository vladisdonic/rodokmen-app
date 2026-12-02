"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { deletePerson } from "@/app/actions/edits";
import { fieldClass } from "@/components/field-styles";
import { DELETE_REASONS, confirmsName, type DeleteReason } from "@/lib/person-delete";

const danger = "text-[#f3c2c9]";

/**
 * Zmazanie osoby je zámerne o krok ťažšie: rozbaliť, prečítať, čoho sa dotkne, zvoliť dôvod
 * a prepísať celé meno. Osoba sa len skryje – obnoviť sa dá v histórii zmien.
 */
export function DeletePerson({ personId, name, impact, blocked }: { personId: number; name: string; impact: string[]; blocked: string | null }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<DeleteReason | null>(null);
  const [note, setNote] = useState("");
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const ready = reason !== null && confirmsName(typed, name) && (reason !== "other" || note.trim() !== "");

  const submit = () =>
    startTransition(async () => {
      const result = await deletePerson(personId, { confirmName: typed, reason: reason!, note: note.trim() || undefined });
      if (!result.ok) setError(result.error);
      else router.push(`/historia?zmazane=${personId}`);
    });

  return (
    <section aria-labelledby="zmazat" className="flex flex-col gap-4 border-t border-edge pt-8">
      <div className="flex flex-col gap-1.5">
        <h2 id="zmazat" className="font-serif text-[30px] leading-none">
          Zmazať osobu
        </h2>
        <p className="text-[13px] text-ink-3">
          Len ak bola pridaná omylom alebo je v rodokmeni dvakrát. Chybný údaj radšej opravte vyššie, zlú väzbu odpojte v časti Rodina.
        </p>
      </div>

      {blocked ? (
        <p className="rounded-control border border-edge-2 px-3 py-2.5 text-[13px] text-ink-3">{blocked}</p>
      ) : !open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={`flex min-h-11 items-center gap-2 self-start rounded-control border border-[#f3c2c9]/40 px-4 text-sm ${danger} hover:border-[#f3c2c9]/70`}
        >
          <Trash2 size={16} strokeWidth={1.6} aria-hidden="true" />
          Zmazať {name}…
        </button>
      ) : (
        <div className="flex flex-col gap-5 rounded-2xl border border-[#f3c2c9]/30 bg-[#24141c] p-4 md:p-5">
          <div className="flex flex-col gap-2">
            <p className="text-[15px] font-medium">Čo sa stane po zmazaní osoby {name}</p>
            <ul className="flex list-disc flex-col gap-1 pl-5 text-sm text-ink-2">
              <li>Zmizne zo súhvezdia, stromu, hľadania aj z fotiek.</li>
              {impact.map((line) => (
                <li key={line}>{line}</li>
              ))}
              <li>Nič sa nevymaže natrvalo – v Histórii zmien sa dá osoba obnoviť aj so všetkými väzbami.</li>
            </ul>
          </div>

          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-sm text-ink-3">Prečo ju mažete?</legend>
            {DELETE_REASONS.map((item) => (
              <label key={item.id} className="flex min-h-10 cursor-pointer items-center gap-3 text-sm">
                <input type="radio" name="reason" value={item.id} checked={reason === item.id} onChange={() => setReason(item.id)} className="size-4 accent-[#f3c2c9]" />
                {item.label}
              </label>
            ))}
            {reason !== null && (
              <textarea
                value={note}
                onChange={(event) => setNote(event.target.value)}
                rows={2}
                maxLength={500}
                placeholder={reason === "duplicate" ? "Napr. ktorá osoba je tá správna (nepovinné)" : reason === "other" ? "Napíšte dôvod" : "Poznámka (nepovinné)"}
                aria-label="Poznámka k zmazaniu"
                className="rounded-control border border-edge-2 bg-panel-deep p-3 text-sm text-ink outline-none focus:border-edge-3"
              />
            )}
          </fieldset>

          <label className="flex flex-col gap-1.5 text-sm">
            <span className="text-ink-3">
              Pre potvrdenie napíšte celé meno: <span className="font-medium text-ink">{name}</span>
            </span>
            <input value={typed} onChange={(event) => setTyped(event.target.value)} autoComplete="off" spellCheck={false} className={`${fieldClass} w-full`} />
          </label>

          {error && (
            <p role="alert" className={`text-[13px] ${danger}`}>
              {error}
            </p>
          )}

          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" onClick={() => setOpen(false)} disabled={pending} className="min-h-11 rounded-control px-4 text-sm text-ink-2">
              Zrušiť
            </button>
            <button
              type="button"
              onClick={submit}
              disabled={!ready || pending}
              className="flex min-h-11 items-center gap-2 rounded-control bg-[#d9667a] px-5 text-sm font-semibold text-night disabled:opacity-40"
            >
              <Trash2 size={16} strokeWidth={1.8} aria-hidden="true" />
              {pending ? "Mažem…" : "Zmazať osobu"}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

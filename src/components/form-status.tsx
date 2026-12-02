import type { ActionResult } from "@/app/actions/edits";

/** Výsledok uloženia vedľa tlačidla (úspech zelenou, chyba ako alert). */
export function FormStatus({ state }: { state: ActionResult | null }) {
  if (!state) return null;
  return (
    <span role={state.ok ? "status" : "alert"} className={`text-[13px] ${state.ok ? "text-child" : "text-[#f3c2c9]"}`}>
      {state.ok ? state.message : state.error}
    </span>
  );
}

export function SubmitButton({ pending, disabled, children }: { pending: boolean; disabled?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="submit"
      disabled={pending || disabled}
      className="min-h-11 rounded-control bg-accent px-5 text-sm font-semibold text-night disabled:opacity-60"
    >
      {pending ? "Ukladám…" : children}
    </button>
  );
}

"use client";

import { useActionState } from "react";
import { updatePartnership, updatePerson, type ActionResult } from "@/app/actions/edits";
import { FormStatus, SubmitButton } from "@/components/form-status";
import { fieldClass } from "@/components/field-styles";

function Field({ label, name, value, hint, type = "text" }: { label: string; name: string; value?: string; hint?: string; type?: string }) {
  return (
    <label className="flex flex-col gap-1.5 text-sm">
      <span className="text-ink-3">{label}</span>
      <input name={name} type={type} defaultValue={value} placeholder={hint} className={`${fieldClass} w-full`} />
    </label>
  );
}

const DATE_HINT = "napr. 16. 6. 1936 alebo 1936";

export function PersonForm({ personId, values }: { personId: number; values: Record<string, string> }) {
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(updatePerson.bind(null, personId), null);

  return (
    <form action={action} className="flex flex-col gap-6">
      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-3 font-serif text-[30px] leading-none">Osoba</legend>
        <Field label="Titul" name="title" value={values.title} />
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="text-ink-3">Pohlavie</span>
          <select name="gender" defaultValue={values.gender} className={`${fieldClass} w-full`}>
            <option value="">neuvedené</option>
            <option value="M">muž</option>
            <option value="Ž">žena</option>
          </select>
        </label>
        <Field label="Meno" name="given_name" value={values.given_name} hint="(neznámy), ak ho nepoznáme" />
        <Field label="Priezvisko" name="surname" value={values.surname} />
        <Field label="Rodné priezvisko" name="birth_surname" value={values.birth_surname} />
        <Field label="Povolanie" name="occupation" value={values.occupation} />
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-3 font-serif text-[30px] leading-none">Život</legend>
        <Field label="Narodenie" name="birth_text" value={values.birth_text} hint={DATE_HINT} />
        <Field label="Miesto narodenia" name="birth_place" value={values.birth_place} />
        <Field label="Úmrtie" name="death_text" value={values.death_text} hint="dátum, rok alebo „zomrel“" />
        <Field label="Miesto úmrtia" name="death_place" value={values.death_place} />
        <Field label="Pochovaný/á" name="burial_place" value={values.burial_place} />
        <Field label="Žijú / žili na mieste" name="residence" value={values.residence} />
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-1 font-serif text-[30px] leading-none">Kontakt</legend>
        <p className="text-[13px] text-ink-3 sm:col-span-2">Telefón a e-mail sa ukazujú len v detaile osoby, nie v zoznamoch ani hľadaní.</p>
        <Field label="Mobil" name="phone" type="tel" value={values.phone} />
        <Field label="E-mail" name="email" type="email" value={values.email} />
      </fieldset>

      <label className="flex flex-col gap-1.5 text-sm">
        <span className="text-ink-3">Poznámka a zdroj</span>
        <textarea name="notes" rows={4} defaultValue={values.notes} className="rounded-control border border-edge-2 bg-panel-deep p-3 text-sm text-ink outline-none focus:border-edge-3" />
      </label>

      <div className="flex items-center justify-end gap-4">
        <FormStatus state={state} />
        <SubmitButton pending={pending}>Uložiť údaje</SubmitButton>
      </div>
    </form>
  );
}

export function PartnershipForm({
  partnership,
  partnerName,
}: {
  partnership: { id: string; kind: "marriage" | "partner"; weddingText: string; weddingPlace: string };
  partnerName: string;
}) {
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(updatePartnership.bind(null, partnership.id), null);

  return (
    <form action={action} className="grid gap-4 rounded-2xl border border-edge-2 bg-panel-deep p-4 sm:grid-cols-[1fr_1fr_1fr]">
      <p className="font-serif text-xl sm:col-span-3">{partnerName}</p>
      <label className="flex flex-col gap-1.5 text-sm">
        <span className="text-ink-3">Vzťah</span>
        <select name="kind" defaultValue={partnership.kind} className={`${fieldClass} w-full`}>
          <option value="marriage">manželstvo</option>
          <option value="partner">partnerstvo bez sobáša</option>
        </select>
      </label>
      <Field label="Sobáš" name="wedding_text" value={partnership.weddingText} hint={DATE_HINT} />
      <Field label="Miesto sobáša" name="wedding_place" value={partnership.weddingPlace} />
      <div className="flex items-center justify-end gap-4 sm:col-span-3">
        <FormStatus state={state} />
        <SubmitButton pending={pending}>Uložiť</SubmitButton>
      </div>
    </form>
  );
}

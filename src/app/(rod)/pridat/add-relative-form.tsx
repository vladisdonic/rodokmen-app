"use client";

import { useActionState, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, X } from "lucide-react";
import { addRelative, linkRelative, type ActionResult } from "@/app/actions/edits";
import { Avatar } from "@/components/avatar";
import { fieldClass } from "@/components/field-styles";
import { PersonPicker } from "@/components/person-picker";
import { indexFamily, partnersOf, type FamilyGraph, type Gender, type Person } from "@/lib/family";
import { NO_RELATION, relationshipToViewer } from "@/lib/kinship";
import { parentSlots } from "@/lib/parents";
import { applyLink, planLink, suggestLinks } from "@/lib/relations";
import { displayName, initials, lifeStatuses, lifespan } from "@/lib/people";
import type { SearchItem } from "@/lib/search";

type Relation = "father" | "mother" | "partner" | "child" | "sibling";

const RELATIONS: { id: Relation; label: string }[] = [
  { id: "father", label: "Otec" },
  { id: "mother", label: "Matka" },
  { id: "partner", label: "Manžel/ka alebo partner/ka" },
  { id: "child", label: "Dieťa" },
  { id: "sibling", label: "Súrodenec" },
];

const DATE_HINT = "napr. 16. 6. 1936 alebo 1936";
const PREVIEW_ID = -1;

type Props = {
  graph: FamilyGraph;
  viewerId: number;
  people: SearchItem[];
  initialAnchorId: number;
  initialRelation?: string;
  initialExistingId?: number;
};

/**
 * Pridanie príbuzného k ľubovoľnej osobe. Ukážka vzťahu sa počíta z grafu s dočasne pridanou
 * osobou, takže ešte pred uložením vidno „bude vaša sesternica“.
 */
export function AddRelativeForm({ graph, viewerId, people, initialAnchorId, initialRelation, initialExistingId }: Props) {
  const router = useRouter();
  const index = useMemo(() => indexFamily(graph), [graph]);
  const statuses = useMemo(() => lifeStatuses(index), [index]);
  const [anchorId, setAnchorId] = useState(initialAnchorId);
  const [picking, setPicking] = useState(false);

  const anchor = index.byId.get(anchorId)!;
  const hasFather = anchor.fatherId !== null && index.byId.has(anchor.fatherId);
  const hasMother = anchor.motherId !== null && index.byId.has(anchor.motherId);
  const available = (relation: Relation) => !(relation === "father" && hasFather) && !(relation === "mother" && hasMother);
  const firstAvailable = RELATIONS.find((item) => item.id === "child" || available(item.id))!.id;
  const [relation, setRelation] = useState<Relation>(
    RELATIONS.some((item) => item.id === initialRelation) && available(initialRelation as Relation) ? (initialRelation as Relation) : firstAvailable,
  );
  const [givenName, setGivenName] = useState("");
  const [gender, setGender] = useState<Gender | "">("");
  const [kind, setKind] = useState<"marriage" | "partner">("marriage");
  const partners = partnersOf(index, anchorId).map(({ id }) => index.byId.get(id)!);
  const [otherParent, setOtherParent] = useState<number | "">(partners.length === 1 ? partners[0].id : "");
  // „Nová osoba“ ju vytvorí, „Už je v rodokmeni“ len prepojí existujúcu (napr. matku s otcom).
  const [source, setSource] = useState<"new" | "existing">(initialExistingId ? "existing" : "new");
  const [existingId, setExistingId] = useState<number | null>(initialExistingId ?? null);

  const effectiveRelation = available(relation) ? relation : firstAvailable;
  const effectiveGender: Gender | null = effectiveRelation === "father" ? "M" : effectiveRelation === "mother" ? "Ž" : gender || null;

  const [state, action, pending] = useActionState<ActionResult | null, FormData>(async (previous, formData) => {
    if (formData.get("source") === "existing") {
      const result = await linkRelative(anchorId, previous, formData);
      if (result.ok) router.push(`/osoba/${anchorId}?prepojene=${result.id}`);
      return result;
    }
    const result = await addRelative(anchorId, previous, formData);
    if (result.ok && result.id) router.push(`/osoba/${result.id}?pridane=1`);
    return result;
  }, null);

  // Graf s dočasnou osobou pre ukážku vzťahu k tomu, kto sa pozerá.
  const preview = useMemo(() => {
    const draft: Person = {
      id: PREVIEW_ID,
      title: null,
      givenName: givenName.trim() || "Nová osoba",
      surname: "",
      birthSurname: null,
      gender: effectiveGender,
      birthText: null,
      birthPlace: null,
      deathText: null,
      deathPlace: null,
      occupation: null,
      fatherId: null,
      motherId: null,
      photoCount: 0,
      documentCount: 0,
      portraitId: null,
    };
    const peopleList = graph.people.map((person) => ({ ...person }));
    const partnerships = [...graph.partnerships];
    const anchorCopy = peopleList.find((person) => person.id === anchorId)!;
    if (effectiveRelation === "father") anchorCopy.fatherId = PREVIEW_ID;
    if (effectiveRelation === "mother") anchorCopy.motherId = PREVIEW_ID;
    if (effectiveRelation === "sibling") {
      draft.fatherId = anchor.fatherId;
      draft.motherId = anchor.motherId;
    }
    if (effectiveRelation === "child") {
      // Rovnaké pravidlo ako na serveri; nejasné pohlavie rodičov ukážke nevadí (server to odmietne).
      const second = otherParent === "" ? undefined : index.byId.get(otherParent);
      try {
        const slots = parentSlots(
          { id: String(anchor.id), gender: anchor.gender },
          second ? { id: String(second.id), gender: second.gender } : null,
        );
        draft.fatherId = slots.father_id ? Number(slots.father_id) : null;
        draft.motherId = slots.mother_id ? Number(slots.mother_id) : null;
      } catch {
        draft.fatherId = anchor.id;
      }
    }
    if (effectiveRelation === "partner") {
      partnerships.push({ id: "preview", a: anchorId, b: PREVIEW_ID, kind, weddingText: null, weddingPlace: null });
    }
    const draftIndex = indexFamily({ people: [...peopleList, draft], partnerships });
    return relationshipToViewer(viewerId, PREVIEW_ID, draftIndex);
  }, [graph, anchorId, anchor, effectiveRelation, effectiveGender, givenName, kind, otherParent, index, viewerId]);

  const otherParentId = effectiveRelation === "child" && otherParent !== "" ? otherParent : undefined;
  const suggestions = useMemo(
    () => (source === "existing" ? suggestLinks(graph, anchorId, effectiveRelation, otherParentId) : []),
    [source, graph, anchorId, effectiveRelation, otherParentId],
  );
  // Prepojenie skontrolujeme už tu (rovnaká funkcia ako na serveri), aby chyba prišla pred odoslaním.
  const link = useMemo(() => {
    if (source !== "existing" || existingId === null) return null;
    try {
      const plan = planLink(graph, anchorId, effectiveRelation, existingId, otherParentId);
      return { error: null, relation: relationshipToViewer(viewerId, existingId, indexFamily(applyLink(graph, plan))) };
    } catch (error) {
      return { error: error instanceof Error ? error.message : "Takto sa prepojiť nedá.", relation: null };
    }
  }, [source, existingId, graph, anchorId, effectiveRelation, otherParentId, viewerId]);
  const existing = existingId !== null ? index.byId.get(existingId) : undefined;
  const subjectName = source === "existing" ? (existing ? displayName(existing) : "Vybraná osoba") : givenName.trim() || "Nová osoba";
  const relationPreview = source === "existing" ? link?.relation : preview;

  const needsParent = state && !state.ok && state.code === "needs-parent";
  const anchorStatus = statuses.get(anchorId) ?? "alive";

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-8 px-4 py-6 md:px-6 md:py-10">
      <div className="flex flex-col gap-3">
        <Link href={`/osoba/${anchorId}`} className="flex items-center gap-1.5 self-start text-sm text-ink-2 hover:text-ink">
          <ChevronLeft size={16} strokeWidth={1.6} aria-hidden="true" />
          Späť na profil
        </Link>
        <p className="text-xs tracking-[0.08em] text-ink-3 uppercase">Rod sa rozrastá</p>
        <h1 className="font-serif text-[44px] leading-none md:text-[56px]">Pridať príbuzného</h1>
      </div>

      <form action={action} className="flex flex-col gap-7">
        <input type="hidden" name="relation" value={effectiveRelation} />
        <input type="hidden" name="source" value={source} />
        {source === "existing" && existingId !== null && <input type="hidden" name="existing" value={existingId} />}

        <section className="flex flex-col gap-3">
          <h2 className="text-xs tracking-[0.08em] text-ink-3 uppercase">Ku komu</h2>
          <div className="flex items-center gap-3 rounded-card border border-edge-2 bg-panel-deep p-3">
            <Avatar initials={initials(anchor)} portraitId={anchor.portraitId} status={anchorStatus} />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate font-serif text-xl leading-tight">{displayName(anchor)}</span>
              <span className="truncate text-xs text-ink-3">
                {[relationshipToViewer(viewerId, anchorId, index), lifespan(anchor, anchorStatus)].filter((part) => part && part !== NO_RELATION).join(" · ")}
              </span>
            </span>
            <button type="button" onClick={() => setPicking((value) => !value)} aria-expanded={picking} className="min-h-10 rounded-control border border-edge-2 px-3 text-sm">
              Zmeniť
            </button>
          </div>
          {picking && (
            <PersonPicker
              autoFocus
              items={people}
              onPick={(item) => {
                setAnchorId(item.id);
                setExistingId(null);
                setPicking(false);
                const nextPartners = partnersOf(index, item.id);
                setOtherParent(nextPartners.length === 1 ? nextPartners[0].id : "");
                window.history.replaceState(null, "", `?k=${item.id}`);
              }}
            />
          )}
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-xs tracking-[0.08em] text-ink-3 uppercase">Kto to je</h2>
          <div role="radiogroup" aria-label="Kto to je" className="flex flex-wrap gap-2">
            {RELATIONS.map((item) => {
              const disabled = !available(item.id);
              const on = effectiveRelation === item.id;
              return (
                <label
                  key={item.id}
                  title={disabled ? `${item.label} je už zapísaný/á` : undefined}
                  className={`flex min-h-10 cursor-pointer items-center rounded-full px-3.5 text-[13px] has-disabled:cursor-not-allowed has-disabled:opacity-40 ${
                    on ? "bg-ink font-medium text-night" : "border border-edge-2 text-ink-2"
                  }`}
                >
                  <input type="radio" value={item.id} checked={on} disabled={disabled} onChange={() => setRelation(item.id)} className="sr-only" />
                  {item.label}
                </label>
              );
            })}
          </div>
          {effectiveRelation === "sibling" && !hasFather && !hasMother && (
            <p className="text-[13px] text-ink-3">
              {displayName(anchor)} nemá zapísaných rodičov. Súrodenca spájajú spoloční rodičia – najprv pridajte otca alebo matku.
            </p>
          )}
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-xs tracking-[0.08em] text-ink-3 uppercase">Je to nová osoba?</h2>
          <div role="radiogroup" aria-label="Je to nová osoba?" className="grid grid-cols-2 gap-1 rounded-control border border-edge-2 bg-panel-deep p-1">
            {(
              [
                ["new", "Nová osoba"],
                ["existing", "Už je v rodokmeni"],
              ] as const
            ).map(([value, label]) => (
              <label
                key={value}
                className={`flex min-h-10 cursor-pointer items-center justify-center rounded-[10px] text-[13px] ${source === value ? "bg-raised font-medium text-ink" : "text-ink-2"}`}
              >
                <input type="radio" checked={source === value} onChange={() => setSource(value)} className="sr-only" />
                {label}
              </label>
            ))}
          </div>
          {source === "existing" && (
            <>
              {existing ? (
                <div className="flex items-center gap-3 rounded-card border border-edge-2 bg-panel-deep p-3">
                  <Avatar initials={initials(existing)} portraitId={existing.portraitId} status={statuses.get(existing.id) ?? "alive"} />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate font-serif text-xl leading-tight">{displayName(existing)}</span>
                    <span className="truncate text-xs text-ink-3">{lifespan(existing, statuses.get(existing.id) ?? "alive")}</span>
                  </span>
                  <button type="button" onClick={() => setExistingId(null)} aria-label="Vybrať inú osobu" className="flex size-10 items-center justify-center rounded-control border border-edge-2">
                    <X size={16} strokeWidth={1.6} aria-hidden="true" />
                  </button>
                </div>
              ) : (
                <>
                  {suggestions.length > 0 && (
                    <div className="flex flex-col gap-2">
                      <p className="text-[13px] text-ink-3">Návrhy</p>
                      <div className="flex flex-wrap gap-2">
                        {suggestions.map((id) => {
                          const person = index.byId.get(id)!;
                          return (
                            <button
                              key={id}
                              type="button"
                              onClick={() => setExistingId(id)}
                              className="flex min-h-11 items-center gap-2 rounded-full border border-edge-2 bg-panel-deep py-1 pr-4 pl-1 text-sm hover:border-edge-3"
                            >
                              <Avatar initials={initials(person)} portraitId={person.portraitId} status={statuses.get(id) ?? "alive"} size={32} />
                              {displayName(person)}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                  <PersonPicker items={people} exclude={[anchorId]} onPick={(item) => setExistingId(item.id)} placeholder="Vyhľadajte osobu v rodokmeni" />
                </>
              )}
            </>
          )}
        </section>

        <section className="grid gap-4 sm:grid-cols-2">
          {(source === "new" || effectiveRelation === "partner" || (effectiveRelation === "child" && partners.length > 0)) && (
            <h2 className="text-xs tracking-[0.08em] text-ink-3 uppercase sm:col-span-2">Údaje</h2>
          )}
          {source === "new" && (
          <>
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="text-ink-3">Meno</span>
            <input name="given_name" required value={givenName} onChange={(event) => setGivenName(event.target.value)} className={`${fieldClass} w-full`} />
          </label>
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="text-ink-3">Priezvisko</span>
            <input name="surname" className={`${fieldClass} w-full`} />
          </label>
          {effectiveRelation === "father" || effectiveRelation === "mother" ? (
            <input type="hidden" name="gender" value={effectiveGender ?? ""} />
          ) : (
            <label className="flex flex-col gap-1.5 text-sm">
              <span className="text-ink-3">Pohlavie</span>
              <select name="gender" value={gender} onChange={(event) => setGender(event.target.value as Gender | "")} className={`${fieldClass} w-full`}>
                <option value="">neuvedené</option>
                <option value="M">muž</option>
                <option value="Ž">žena</option>
              </select>
            </label>
          )}
          </>
          )}
          {effectiveRelation === "child" && partners.length > 0 && (
            <label className="flex flex-col gap-1.5 text-sm">
              <span className="text-ink-3">Druhý rodič</span>
              <select
                name="other_parent"
                value={otherParent}
                onChange={(event) => setOtherParent(event.target.value ? Number(event.target.value) : "")}
                className={`${fieldClass} w-full`}
              >
                <option value="">neuvedený</option>
                {partners.map((partner) => (
                  <option key={partner.id} value={partner.id}>
                    {displayName(partner)}
                  </option>
                ))}
              </select>
            </label>
          )}
          {source === "new" && (
            <>
              <label className="flex flex-col gap-1.5 text-sm">
                <span className="text-ink-3">Narodenie</span>
                <input name="birth_text" placeholder={DATE_HINT} className={`${fieldClass} w-full`} />
              </label>
              <label className="flex flex-col gap-1.5 text-sm">
                <span className="text-ink-3">Miesto narodenia</span>
                <input name="birth_place" className={`${fieldClass} w-full`} />
              </label>
            </>
          )}
          {effectiveRelation === "partner" && (
            <>
              <label className="flex flex-col gap-1.5 text-sm">
                <span className="text-ink-3">Vzťah</span>
                <select name="kind" value={kind} onChange={(event) => setKind(event.target.value as "marriage" | "partner")} className={`${fieldClass} w-full`}>
                  <option value="marriage">manželstvo</option>
                  <option value="partner">partnerstvo bez sobáša</option>
                </select>
              </label>
              {kind === "marriage" && (
                <>
                  <label className="flex flex-col gap-1.5 text-sm">
                    <span className="text-ink-3">Sobáš</span>
                    <input name="wedding_text" placeholder={DATE_HINT} className={`${fieldClass} w-full`} />
                  </label>
                  <label className="flex flex-col gap-1.5 text-sm sm:col-span-2">
                    <span className="text-ink-3">Miesto sobáša</span>
                    <input name="wedding_place" className={`${fieldClass} w-full`} />
                  </label>
                </>
              )}
            </>
          )}
        </section>

        <p className="rounded-2xl bg-panel px-[18px] py-4 text-[15px] leading-relaxed" aria-live="polite">
          {source === "existing" && existingId === null ? (
            <>Vyberte osobu, ktorú chcete prepojiť.</>
          ) : link?.error ? (
            <span className="text-[#f3c2c9]">{link.error}</span>
          ) : relationPreview === NO_RELATION ? (
            <>
              {subjectName} bude s vami <span className="text-accent">bez priamej väzby</span>.
            </>
          ) : (
            <>
              {subjectName} bude <span className="text-accent">{relationPreview}</span>.
            </>
          )}
        </p>

        {state && !state.ok && (
          <div role="alert" className="flex flex-wrap items-center gap-3 rounded-control bg-[#3a1f2a] px-3 py-2.5 text-[13px] text-[#f3c2c9]">
            {state.error}
            {needsParent && (
              <button type="button" onClick={() => setRelation(hasFather ? "mother" : "father")} className="min-h-9 rounded-control border border-[#f3c2c9]/40 px-3 text-[#f3c2c9]">
                Pridať najprv {hasFather ? "matku" : "otca"}
              </button>
            )}
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={pending || (source === "existing" && (existingId === null || Boolean(link?.error)))}
            className="min-h-11 rounded-control bg-accent px-6 text-sm font-semibold text-night disabled:opacity-60"
          >
            {pending ? "Ukladám…" : source === "existing" ? "Prepojiť" : "Pridať do rodokmeňa"}
          </button>
        </div>
      </form>
    </div>
  );
}

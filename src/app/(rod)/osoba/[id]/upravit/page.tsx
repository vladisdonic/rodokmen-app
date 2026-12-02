import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, ChevronRight, Plus, ScrollText } from "lucide-react";
import { getEditablePerson, getFamilyGraph, getPersonStory } from "@/lib/data";
import { childrenOf, indexFamily, partnersOf, type FamilyIndex } from "@/lib/family";
import { displayName, initials, lifeStatuses, lifespan } from "@/lib/people";
import { isBlankPageBody } from "@/lib/page-content";
import { deletionImpact } from "@/lib/person-delete";
import { defaultPersonId, getViewerId } from "@/lib/viewer";
import { DeletePerson } from "./delete-person";
import { FamilyLinks, type FamilyLinkRow } from "./family-links";
import { PartnershipForm, PersonForm } from "./forms";

export const metadata: Metadata = { title: "Doplniť údaje" };

/** Rodičia (aj prázdne miesta na doplnenie), partneri a deti osoby. */
function familyRows(index: FamilyIndex, id: number): FamilyLinkRow[] {
  const person = index.byId.get(id)!;
  const statuses = lifeStatuses(index);
  const member = (memberId: number | null) => {
    const found = memberId !== null ? index.byId.get(memberId) : undefined;
    if (!found) return null;
    const status = statuses.get(found.id) ?? "alive";
    return { id: found.id, name: displayName(found), initials: initials(found), portraitId: found.portraitId, status, meta: lifespan(found, status) };
  };
  const partnerLabel = (kind: string) =>
    kind === "partner" ? (person.gender === "Ž" ? "Partner" : "Partnerka") : person.gender === "Ž" ? "Manžel" : "Manželka";
  return [
    { relation: "father", label: "Otec", member: member(person.fatherId) },
    { relation: "mother", label: "Matka", member: member(person.motherId) },
    ...partnersOf(index, id).map(({ id: partnerId, partnership }) => ({
      relation: "partner" as const,
      label: partnerLabel(partnership.kind),
      member: member(partnerId),
    })),
    ...childrenOf(index, id).map((childId) => {
      const child = index.byId.get(childId)!;
      return { relation: "child" as const, label: child.gender === "Ž" ? "Dcéra" : child.gender === "M" ? "Syn" : "Dieťa", member: member(childId) };
    }),
  ];
}

export default async function EditPersonPage({ params }: PageProps<"/osoba/[id]/upravit">) {
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const [graph, editable, viewerId] = await Promise.all([getFamilyGraph(), getEditablePerson(id), getViewerId()]);
  const index = indexFamily(graph);
  const person = index.byId.get(id);
  if (!person || !editable) notFound();
  const story = await getPersonStory(editable.uuid);
  const deleteBlocked =
    id === viewerId
      ? "Toto ste vy (pozeráte sa ako táto osoba). Ak ju chcete zmazať, najprv sa v hlavičke prepnite na niekoho iného."
      : id === defaultPersonId()
        ? "Táto osoba je predvolený pohľad rodokmeňa a nedá sa zmazať."
        : null;


  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-10 px-4 py-6 md:px-6 md:py-10">
      <div className="flex flex-col gap-3">
        <Link href={`/osoba/${id}`} className="flex items-center gap-1.5 self-start text-sm text-ink-2 hover:text-ink">
          <ChevronLeft size={16} strokeWidth={1.6} aria-hidden="true" />
          Späť na profil
        </Link>
        <p className="text-xs tracking-[0.08em] text-ink-3 uppercase">Doplniť údaje</p>
        <h1 className="font-serif text-[44px] leading-none md:text-[56px]">{displayName(person)}</h1>
        <p className="text-sm text-ink-3">
          Upravovať môže každý z rodiny. Každá zmena sa zapíše do{" "}
          <Link href={`/historia?osoba=${id}`} className="underline underline-offset-[3px]">
            histórie zmien
          </Link>{" "}
          pod menom, ako sa pozeráte, a dá sa vrátiť.
        </p>
      </div>

      <PersonForm personId={id} values={editable.values} />

      <Link
        href={`/osoba/${id}/pribeh`}
        className="flex min-h-14 items-center justify-between gap-3 rounded-2xl border border-edge-2 bg-panel-deep px-5 text-sm hover:border-edge-3"
      >
        <span className="flex items-center gap-3">
          <ScrollText size={20} strokeWidth={1.4} className="text-ink-3" aria-hidden="true" />
          Príbeh – vlastnými slovami, s nadpismi a zoznamami
        </span>
        <ChevronRight size={16} strokeWidth={1.6} className="text-ink-3" aria-hidden="true" />
      </Link>

      <section className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <h2 className="font-serif text-[30px] leading-none">Rodina</h2>
          <p className="text-[13px] text-ink-3">
            Zle zapísanú väzbu odpojte, chýbajúceho rodiča doplňte. Súrodencov spájajú spoloční rodičia.
          </p>
        </div>
        <FamilyLinks personId={id} personName={displayName(person)} rows={familyRows(index, id)} />
      </section>

      {editable.partnerships.length > 0 && (
        <section className="flex flex-col gap-4">
          <h2 className="font-serif text-[30px] leading-none">Manželstvá a partnerstvá</h2>
          {editable.partnerships.map((partnership) => (
            <PartnershipForm
              key={partnership.id}
              partnership={partnership}
              partnerName={displayName(index.byId.get(partnership.partnerId)!)}
            />
          ))}
        </section>
      )}

      <Link
        href={`/pridat?k=${id}`}
        className="flex min-h-14 items-center justify-center gap-2 rounded-2xl border border-dashed border-edge-3 text-sm text-ink-2 hover:text-ink"
      >
        <Plus size={16} strokeWidth={1.8} aria-hidden="true" />
        Pridať rodiča, súrodenca, partnera alebo dieťa
      </Link>

      <DeletePerson
        personId={id}
        name={displayName(person)}
        impact={deletionImpact(index, id, { photos: person.photoCount, hasStory: !isBlankPageBody(story.body) })}
        blocked={deleteBlocked}
      />
    </div>
  );
}

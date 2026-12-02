import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { savePersonStory } from "@/app/actions/edits";
import { PageEditor } from "@/components/page-editor";
import { getFamilyGraph, getPersonDetail, getPersonStory } from "@/lib/data";
import { indexFamily } from "@/lib/family";
import { displayName } from "@/lib/people";
import { storyPrompts } from "@/lib/story-prompts";

export const metadata: Metadata = { title: "Upraviť príbeh" };

export default async function EditStoryPage({ params }: PageProps<"/osoba/[id]/pribeh">) {
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const [graph, detail] = await Promise.all([getFamilyGraph(), getPersonDetail(id)]);
  const person = indexFamily(graph).byId.get(id);
  if (!person || !detail) notFound();
  const story = await getPersonStory(detail.uuid);

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-6 md:px-6 md:py-10">
      <div className="flex flex-col gap-3">
        <Link href={`/osoba/${id}#pribeh`} className="flex items-center gap-1.5 self-start text-sm text-ink-2 hover:text-ink">
          <ChevronLeft size={16} strokeWidth={1.6} aria-hidden="true" />
          Späť na profil
        </Link>
        <p className="text-xs tracking-[0.08em] text-ink-3 uppercase">Príbeh</p>
        <h1 className="font-serif text-[44px] leading-none md:text-[56px]">{displayName(person)}</h1>
        <p className="text-sm text-ink-3">
          Napíšte, čo o {person.gender === "Ž" ? "nej" : "ňom"} viete: {storyPrompts(person.gender).join(", ")}. Upravovať
          môže každý z rodiny, zmena sa zapíše do{" "}
          <Link href={`/historia?osoba=${id}`} className="underline underline-offset-[3px]">
            histórie zmien
          </Link>{" "}
          a dá sa vrátiť.
        </p>
      </div>

      <PageEditor
        save={savePersonStory.bind(null, id)}
        version={story.version}
        body={story.body}
        doneHref={`/osoba/${id}#pribeh`}
        label={`Príbeh – ${displayName(person)}`}
        saveLabel="Uložiť príbeh"
      />
    </div>
  );
}

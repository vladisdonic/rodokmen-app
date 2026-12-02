import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { updatePage } from "@/app/actions/edits";
import { PageEditor } from "@/components/page-editor";
import { getPage } from "@/lib/data";

export const metadata: Metadata = { title: "Upraviť návod" };

export default async function EditGuidePage() {
  const page = await getPage("navod");
  if (!page) notFound();

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-6 md:px-6 md:py-10">
      <div className="flex flex-col gap-3">
        <Link href="/navod" className="flex items-center gap-1.5 self-start text-sm text-ink-2 hover:text-ink">
          <ChevronLeft size={16} strokeWidth={1.6} aria-hidden="true" />
          Späť na návod
        </Link>
        <p className="text-xs tracking-[0.08em] text-ink-3 uppercase">Upraviť návod</p>
        <p className="text-sm text-ink-3">
          Upravovať môže každý z rodiny. Zmena sa zapíše do{" "}
          <Link href="/historia" className="underline underline-offset-[3px]">
            histórie zmien
          </Link>{" "}
          pod menom, ako sa pozeráte, a dá sa vrátiť.
        </p>
      </div>

      <PageEditor
        save={updatePage.bind(null, page.slug)}
        version={page.version}
        title={page.title}
        body={page.body}
        doneHref="/navod"
        label="Text návodu"
        saveLabel="Uložiť návod"
      />
    </div>
  );
}

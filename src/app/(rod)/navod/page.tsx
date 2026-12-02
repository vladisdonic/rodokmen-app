import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Pencil } from "lucide-react";
import { PageBody } from "@/components/page-body";
import { getFamilyGraph, getPage } from "@/lib/data";
import { formatTimestamp } from "@/lib/dates";
import { indexFamily } from "@/lib/family";
import { displayName } from "@/lib/people";

export const metadata: Metadata = { title: "Návod" };

export default async function GuidePage() {
  const [page, graph] = await Promise.all([getPage("navod"), getFamilyGraph()]);
  if (!page) notFound();
  const author = page.updatedBy !== null ? indexFamily(graph).byId.get(page.updatedBy) : undefined;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-6 md:px-6 md:py-10">
      <div className="flex flex-col gap-3">
        <p className="text-xs tracking-[0.08em] text-ink-3 uppercase">Pre rodinu</p>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h1 className="font-serif text-[44px] leading-none md:text-[56px]">{page.title}</h1>
          <Link
            href="/navod/upravit"
            className="flex min-h-11 items-center gap-2 rounded-control border border-edge-2 bg-panel px-4 text-sm hover:border-edge-3"
          >
            <Pencil size={16} strokeWidth={1.6} aria-hidden="true" />
            Upraviť
          </Link>
        </div>
        <p className="text-[13px] text-ink-3">
          {page.updatedAt ? (
            <>
              Naposledy upravil{author?.gender === "Ž" ? "a" : ""} {author ? displayName(author) : "neznámy"} ·{" "}
              {formatTimestamp(page.updatedAt)} ·{" "}
            </>
          ) : (
            <>Zatiaľ bez úprav · </>
          )}
          <Link href="/historia" className="text-ink-2 underline underline-offset-[3px] hover:text-ink">
            História zmien
          </Link>
        </p>
      </div>

      <PageBody body={page.body} />
    </div>
  );
}

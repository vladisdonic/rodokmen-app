import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { archiveHints } from "@/lib/archive-hints";
import { getFamilyGraph, getFlaggedNotes, getMedia } from "@/lib/data";
import { indexFamily } from "@/lib/family";
import { buildSearchItems } from "@/lib/people";
import { getViewerId } from "@/lib/viewer";
import { Documents } from "./documents";

export const metadata: Metadata = { title: "Dokumenty" };

export default async function DocumentsPage({ searchParams }: PageProps<"/dokumenty">) {
  const [graph, viewerId, documents, notes, params] = await Promise.all([
    getFamilyGraph(),
    getViewerId(),
    getMedia({ kinds: ["document"] }),
    getFlaggedNotes(),
    searchParams,
  ]);
  if (viewerId === null) redirect("/kto-ste");
  const index = indexFamily(graph);
  const person = typeof params.osoba === "string" && Number.isInteger(Number(params.osoba)) ? Number(params.osoba) : null;

  return (
    <Documents
      graph={graph}
      documents={documents}
      hints={archiveHints(index, notes)}
      people={buildSearchItems(index)}
      initialDocument={typeof params.dokument === "string" ? params.dokument : null}
      upload={params.nahrat === "1" ? { people: person !== null ? [person] : [] } : null}
    />
  );
}

import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getFamilyGraph } from "@/lib/data";
import { indexFamily } from "@/lib/family";
import { buildSearchItems } from "@/lib/people";
import { getViewerId } from "@/lib/viewer";
import { AddRelativeForm } from "./add-relative-form";

export const metadata: Metadata = { title: "Pridať príbuzného" };

export default async function AddRelativePage({ searchParams }: PageProps<"/pridat">) {
  const [graph, viewerId, params] = await Promise.all([getFamilyGraph(), getViewerId(), searchParams]);
  if (viewerId === null) redirect("/kto-ste");
  const index = indexFamily(graph);
  const requested = Number(params.k);
  const relation = typeof params.vztah === "string" ? params.vztah : undefined;

  return (
    <AddRelativeForm
      graph={graph}
      viewerId={viewerId}
      people={buildSearchItems(index)}
      initialAnchorId={index.byId.has(requested) ? requested : viewerId}
      initialRelation={relation}
      initialExistingId={index.byId.has(Number(params.s)) ? Number(params.s) : undefined}
    />
  );
}

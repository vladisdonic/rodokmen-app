import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getFamilyGraph } from "@/lib/data";
import { indexFamily } from "@/lib/family";
import { buildSearchItems } from "@/lib/people";
import { getViewerId } from "@/lib/viewer";
import { FamilyTree } from "./family-tree";

export const metadata: Metadata = { title: "Strom" };

export default async function TreePage() {
  const [graph, viewerId] = await Promise.all([getFamilyGraph(), getViewerId()]);
  if (viewerId === null) redirect("/kto-ste");
  return <FamilyTree graph={graph} viewerId={viewerId} people={buildSearchItems(indexFamily(graph))} />;
}

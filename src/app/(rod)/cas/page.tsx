import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getFamilyGraph } from "@/lib/data";
import { getViewerId } from "@/lib/viewer";
import { FamilyTimeline } from "./family-timeline";

export const metadata: Metadata = { title: "Časová os" };

export default async function TimelinePage() {
  const [graph, viewerId] = await Promise.all([getFamilyGraph(), getViewerId()]);
  if (viewerId === null) redirect("/kto-ste");
  return <FamilyTimeline graph={graph} viewerId={viewerId} />;
}

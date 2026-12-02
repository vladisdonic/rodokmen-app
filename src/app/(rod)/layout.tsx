import { redirect } from "next/navigation";
import { SiteHeader } from "@/components/site-header";
import { TabBar } from "@/components/tab-bar";
import { getFamilyGraph } from "@/lib/data";
import { indexFamily } from "@/lib/family";
import { buildSearchItems, displayName, initials } from "@/lib/people";
import { getViewerId } from "@/lib/viewer";

export default async function RodLayout({ children }: LayoutProps<"/">) {
  const [graph, viewerId] = await Promise.all([getFamilyGraph(), getViewerId()]);
  // Cookie s neexistujúcou osobou (napr. po zmazaní) – vybrať znova.
  if (viewerId === null) redirect("/kto-ste");

  const index = indexFamily(graph);
  const viewer = index.byId.get(viewerId)!;

  return (
    <>
      <SiteHeader
        viewer={{ id: viewer.id, name: displayName(viewer), initials: initials(viewer) }}
        searchItems={buildSearchItems(index)}
      />
      <main className="relative flex flex-1 flex-col pb-(--tab-bar-h) md:pb-0">{children}</main>
      <TabBar />
    </>
  );
}

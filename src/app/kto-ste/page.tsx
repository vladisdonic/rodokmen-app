import type { Metadata } from "next";
import { getFamilyGraph } from "@/lib/data";
import { yearOf } from "@/lib/dates";
import { indexFamily } from "@/lib/family";
import { kinshipDistances } from "@/lib/kinship";
import { displayName, lifeStatuses, needsName } from "@/lib/people";
import { defaultPersonId, getViewerId } from "@/lib/viewer";
import { ViewerPicker } from "./viewer-picker";

export const metadata: Metadata = { title: "Kto ste?" };

const ADULT_AGE = 18;

export default async function WhoAreYouPage({ searchParams }: PageProps<"/kto-ste">) {
  const [graph, viewerId, { next }] = await Promise.all([getFamilyGraph(), getViewerId(), searchParams]);
  const index = indexFamily(graph);
  const statuses = lifeStatuses(index);
  const fallbackId = defaultPersonId();
  const thisYear = new Date().getFullYear();
  const distances = kinshipDistances(fallbackId, index);

  // Žijúci dospelí, najbližší príbuzní predvolenej osoby najskôr.
  const candidates = graph.people
    .filter((person) => statuses.get(person.id) === "alive" && !needsName(person))
    .filter((person) => {
      const year = yearOf(person.birthText);
      return year === null || thisYear - year >= ADULT_AGE;
    })
    .map((person) => ({ id: person.id, distance: distances.get(person.id) ?? Infinity }))
    .sort(
      (left, right) =>
        left.distance - right.distance ||
        displayName(index.byId.get(left.id)!).localeCompare(displayName(index.byId.get(right.id)!), "sk"),
    )
    .map(({ id }) => id);

  return (
    <ViewerPicker
      graph={graph}
      candidateIds={candidates}
      initialId={viewerId ?? fallbackId}
      fallbackId={fallbackId}
      next={typeof next === "string" ? next : undefined}
    />
  );
}

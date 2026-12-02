import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getFamilyGraph, getMedia } from "@/lib/data";
import { indexFamily } from "@/lib/family";
import { buildSearchItems } from "@/lib/people";
import { getPhotoTags } from "@/lib/photo-tags-data";
import { getViewerId } from "@/lib/viewer";
import { Gallery } from "./gallery";

export const metadata: Metadata = { title: "Fotky a videá" };

export default async function GalleryPage({ searchParams }: PageProps<"/galeria">) {
  const [graph, viewerId, media, params] = await Promise.all([
    getFamilyGraph(),
    getViewerId(),
    getMedia({ kinds: ["photo", "video"] }),
    searchParams,
  ]);
  if (viewerId === null) redirect("/kto-ste");
  const tags = await getPhotoTags(media.map((item) => item.id));
  const number = (value: unknown) => (typeof value === "string" && Number.isInteger(Number(value)) ? Number(value) : null);

  return (
    <Gallery
      graph={graph}
      media={media}
      tags={tags}
      viewerId={viewerId}
      people={buildSearchItems(indexFamily(graph))}
      initialPerson={number(params.osoba)}
      initialPhoto={typeof params.foto === "string" ? params.foto : null}
      openUpload={params.nahrat === "1"}
    />
  );
}

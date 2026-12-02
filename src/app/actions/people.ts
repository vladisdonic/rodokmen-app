"use server";

import { getFamilyGraph } from "@/lib/data";
import { indexFamily } from "@/lib/family";
import { buildSearchItems } from "@/lib/people";
import type { SearchItem } from "@/lib/search";

/**
 * Celý rodokmeň na vyhľadanie osoby pri označovaní na fotke. Načíta sa až pri otvorení editora,
 * aby nešiel v payloade každého profilu (aplikácia je celá za Basic Auth v proxy).
 */
export async function getTaggablePeople(): Promise<SearchItem[]> {
  return buildSearchItems(indexFamily(await getFamilyGraph()));
}

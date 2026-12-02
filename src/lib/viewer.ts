import "server-only";
import { cookies } from "next/headers";
import { getFamilyGraph } from "./data";
import { query } from "./db";
import { VIEWER_COOKIE } from "./cookies";

export function defaultPersonId() {
  const value = Number(process.env.DEFAULT_PERSON_LEGACY_ID ?? "1");
  return Number.isInteger(value) && value > 0 ? value : 1;
}

/** Id osoby z cookie, ak v rode existuje. */
export async function getViewerId(): Promise<number | null> {
  const value = Number((await cookies()).get(VIEWER_COOKIE)?.value);
  if (!Number.isInteger(value)) return null;
  const graph = await getFamilyGraph();
  return graph.people.some((person) => person.id === value) ? value : null;
}

/** UUID osoby z pohľadu ako podpis zmien (na dôveru, nie overenie). */
export async function getViewerUuid(): Promise<string | null> {
  const viewerId = await getViewerId();
  if (viewerId === null) return null;
  const [row] = await query<{ id: string }>("select id from live_people where legacy_id = $1", [viewerId]);
  return row?.id ?? null;
}

import "server-only";
import { query } from "./db";
import type { Box, PhotoTag } from "./photo-tags";

type TagRow = {
  media_id: string;
  person_id: number | null;
  guest_id: string | null;
  label: string | null;
  x: number | null;
  y: number | null;
  w: number | null;
  h: number | null;
};

const toBox = (row: TagRow): Box | null =>
  row.x === null || row.y === null || row.w === null || row.h === null ? null : { x: row.x, y: row.y, w: row.w, h: row.h };

/** Označenia na fotkách (osoby z rodokmeňa aj ľudia mimo neho) podľa id súboru. */
export async function getPhotoTags(mediaIds: string[]): Promise<Record<string, PhotoTag[]>> {
  if (mediaIds.length === 0) return {};
  const rows = await query<TagRow>(
    `select mp.media_id, p.legacy_id as person_id, null::uuid as guest_id, null as label, mp.x, mp.y, mp.w, mp.h
     from media_people mp join live_people p on p.id = mp.person_id
     where mp.media_id = any($1::uuid[])
     union all
     select g.media_id, null, g.id, g.label, g.x, g.y, g.w, g.h
     from media_guests g
     where g.media_id = any($1::uuid[])`,
    [mediaIds],
  );
  const tags: Record<string, PhotoTag[]> = {};
  for (const row of rows) {
    const tag: PhotoTag =
      row.guest_id !== null
        ? { kind: "guest", key: `g:${row.guest_id}`, guestId: row.guest_id, label: row.label ?? "", box: toBox(row) }
        : { kind: "person", key: `p:${row.person_id}`, personId: row.person_id!, box: toBox(row) };
    (tags[row.media_id] ??= []).push(tag);
  }
  return tags;
}

/** Poznámky ľudí mimo rodokmeňa podľa id označenia (pre históriu zmien). */
export async function getGuestLabels(): Promise<Map<string, string>> {
  const rows = await query<{ id: string; label: string }>("select id, label from media_guests");
  return new Map(rows.map((row) => [row.id, row.label]));
}

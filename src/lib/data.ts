import "server-only";
import { unstable_cache } from "next/cache";
import { cache } from "react";
import type { JSONContent } from "@tiptap/core";
import { query } from "./db";
import type { FamilyGraph, Gender, PartnershipKind, Person } from "./family";
import type { DocType, MediaItem, MediaKind } from "./media";
import { EMPTY_PAGE_BODY, STORY_TITLE, personStorySlug } from "./page-content";

type PersonRow = {
  id: number;
  title: string | null;
  given_name: string;
  surname: string;
  birth_surname: string | null;
  gender: Gender | null;
  birth_text: string | null;
  birth_place: string | null;
  death_text: string | null;
  death_place: string | null;
  occupation: string | null;
  father_id: number | null;
  mother_id: number | null;
  photo_count: number;
  document_count: number;
  portrait_id: string | null;
  is_linked: boolean;
};

type PartnershipRow = {
  id: string;
  a: number;
  b: number;
  kind: PartnershipKind;
  wedding_text: string | null;
  wedding_place: string | null;
};

/** Tag kešovaného rodu; každá úprava cez server action ho zneplatní (`run` v actions/edits.ts). */
export const FAMILY_GRAPH_TAG = "family-graph";

/**
 * Celý rod (≈300 osôb) jedným dotazom; vzťahy a rozloženie sa počítajú na klientovi.
 * Prázdne riadky z hárku (bez mena aj väzieb) vynecháme.
 */
async function loadFamilyGraph(): Promise<FamilyGraph> {
  const [peopleRows, partnershipRows] = await Promise.all([
    query<PersonRow>(`
      select
        p.legacy_id as id, p.title, p.given_name, p.surname, p.birth_surname, p.gender,
        p.birth_text, p.birth_place, p.death_text, p.death_place, p.occupation,
        f.legacy_id as father_id, m.legacy_id as mother_id,
        coalesce(counts.photos, 0)::int as photo_count,
        coalesce(counts.documents, 0)::int as document_count,
        (
          select m.id from media_people mp join media m on m.id = mp.media_id
          where mp.person_id = p.id and m.kind = 'photo'
          order by coalesce(m.id = p.portrait_media_id, false) desc, coalesce(m.person_id = p.id, false) desc, m.created_at
          limit 1
        ) as portrait_id,
        (
          f.id is not null or m.id is not null
          or exists (select 1 from live_people c where c.father_id = p.id or c.mother_id = p.id)
          or exists (
            select 1 from partnerships pa
            join live_people o on o.id = case when pa.person_a_id = p.id then pa.person_b_id else pa.person_a_id end
            where p.id in (pa.person_a_id, pa.person_b_id)
          )
        ) as is_linked
      from live_people p
      left join live_people f on f.id = p.father_id
      left join live_people m on m.id = p.mother_id
      left join (
        select mp.person_id,
          count(*) filter (where media.kind = 'photo') as photos,
          count(*) filter (where media.kind = 'document') as documents
        from media_people mp
        join media on media.id = mp.media_id
        group by mp.person_id
      ) counts on counts.person_id = p.id
      -- live_people = bez zmazaných (skrytých) osôb; ich väzby ostávajú v databáze na obnovenie.
      order by p.legacy_id
    `),
    query<PartnershipRow>(`
      select pa.id, a.legacy_id as a, b.legacy_id as b, pa.kind, pa.wedding_text, pa.wedding_place
      from partnerships pa
      join live_people a on a.id = pa.person_a_id
      join live_people b on b.id = pa.person_b_id
    `),
  ]);

  const people: Person[] = peopleRows
    .filter((row) => row.is_linked || row.given_name.trim() || row.surname.trim())
    .map((row) => ({
      id: row.id,
      title: row.title,
      givenName: row.given_name.trim(),
      surname: row.surname.trim(),
      birthSurname: row.birth_surname,
      gender: row.gender,
      birthText: row.birth_text,
      birthPlace: row.birth_place,
      deathText: row.death_text,
      deathPlace: row.death_place,
      occupation: row.occupation,
      fatherId: row.father_id,
      motherId: row.mother_id,
      photoCount: row.photo_count,
      documentCount: row.document_count,
      portraitId: row.portrait_id,
    }));

  return {
    people,
    partnerships: partnershipRows.map((row) => ({
      id: row.id,
      a: row.a,
      b: row.b,
      kind: row.kind,
      weddingText: row.wedding_text,
      weddingPlace: row.wedding_place,
    })),
  };
}

/**
 * Rod číta layout pri každom renderi (aj pri prefetchi odkazu), preto je v dátovej keši naprieč požiadavkami –
 * inak by každý render ťahal ~45 KB z Postgresu a to je prenos dát z Neonu. Úpravy ho zneplatnia tagom,
 * hodina je poistka pre zápisy mimo aplikácie (skripty). `cache` zlúči volania v jednom renderi.
 */
export const getFamilyGraph = cache(
  unstable_cache(loadFamilyGraph, ["family-graph"], { tags: [FAMILY_GRAPH_TAG], revalidate: 3600 }),
);

export type PersonDetail = {
  uuid: string;
  id: number;
  residence: string | null;
  phone: string | null;
  email: string | null;
  burialPlace: string | null;
  notes: string | null;
  /** Ručne vybraný ilustračný obrázok; platný je len kým je osoba na fotke označená. */
  portraitMediaId: string | null;
  updatedAt: string;
};

/** Údaje, ktoré sa ukazujú len v detaile osoby (kontakty, poznámky), nie v grafe ani hľadaní. */
export async function getPersonDetail(legacyId: number): Promise<PersonDetail | null> {
  const [row] = await query<{
    uuid: string;
    id: number;
    residence: string | null;
    phone: string | null;
    email: string | null;
    burial_place: string | null;
    notes: string | null;
    portrait_media_id: string | null;
    updated_at: Date;
  }>(
    `select id as uuid, legacy_id as id, residence, phone, email, burial_place, notes, portrait_media_id, updated_at
     from live_people where legacy_id = $1`,
    [legacyId],
  );
  if (!row) return null;
  return {
    uuid: row.uuid,
    id: row.id,
    residence: row.residence,
    phone: row.phone,
    email: row.email,
    burialPlace: row.burial_place,
    notes: row.notes,
    portraitMediaId: row.portrait_media_id,
    updatedAt: row.updated_at.toISOString(),
  };
}

type MediaRow = {
  id: string;
  kind: MediaKind;
  title: string;
  folder: string | null;
  year: number | null;
  place: string | null;
  source: string | null;
  doc_type: DocType | null;
  transcript: string | null;
  content_type: string | null;
  has_thumb: boolean;
  drive_file_id: string | null;
  created_at: Date;
  people: number[] | null;
};

/** Médiá aj s označenými osobami; `personId` = len tie, kde je osoba označená. */
export async function getMedia(filter: { kinds?: MediaKind[]; personId?: number } = {}): Promise<MediaItem[]> {
  const rows = await query<MediaRow>(
    `select m.id, m.kind, m.title, m.folder, m.year, m.place, m.source, m.doc_type, m.transcript, m.content_type,
            m.thumb_key is not null as has_thumb, m.drive_file_id, m.created_at,
            array_remove(array_agg(p.legacy_id order by p.legacy_id), null) as people
     from media m
     left join media_people mp on mp.media_id = m.id
     left join live_people p on p.id = mp.person_id
     where ($1::text[] is null or m.kind = any($1))
     group by m.id
     having $2::int is null or $2 = any(array_agg(p.legacy_id))
     order by m.year nulls last, m.created_at`,
    [filter.kinds ?? null, filter.personId ?? null],
  );
  return rows.map((row) => ({
    id: row.id,
    kind: row.kind,
    title: row.title,
    folder: row.folder,
    year: row.year,
    place: row.place,
    source: row.source,
    docType: row.doc_type,
    transcript: row.transcript,
    contentType: row.content_type,
    hasThumb: row.has_thumb,
    people: row.people ?? [],
    fromDrive: row.drive_file_id !== null,
    createdAt: row.created_at.toISOString(),
  }));
}

export type ChangeEntry = {
  id: number;
  at: string;
  authorId: number | null;
  entity: "person" | "partnership" | "media" | "media_people" | "media_guest" | "page";
  entityId: string;
  action: "create" | "update" | "delete";
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  revertsId: number | null;
  revertedAt: string | null;
  /** Osoby, ktorých sa zmena týka (legacy_id), na filter a odkazy. */
  people: number[];
};

/**
 * História zmien. Osoby k zmene: samotná osoba, obe osoby partnerstva, osoba v označení na fotke
 * a osoby označené na médiu.
 */
export async function getChanges(filter: { personId?: number; limit?: number } = {}): Promise<ChangeEntry[]> {
  const rows = await query<{
    id: string;
    at: Date;
    author_id: number | null;
    entity: ChangeEntry["entity"];
    entity_id: string;
    action: ChangeEntry["action"];
    before: Record<string, unknown> | null;
    after: Record<string, unknown> | null;
    reverts_id: string | null;
    reverted_at: Date | null;
    people: number[] | null;
  }>(
    `with related as (
       select c.id, p.legacy_id
       from changes c
       join people p on p.id::text in (
         case when c.entity = 'person' then c.entity_id end,
         coalesce(c.after, c.before) ->> 'person_a_id',
         coalesce(c.after, c.before) ->> 'person_b_id',
         coalesce(c.after, c.before) ->> 'person_id'
       )
       union
       select c.id, p.legacy_id
       from changes c
       join media_people mp on c.entity = 'media' and mp.media_id::text = c.entity_id
       join people p on p.id = mp.person_id
       union
       -- Človek mimo rodokmeňa nemá profil – zmena patrí osobám označeným na tej istej fotke.
       select c.id, p.legacy_id
       from changes c
       join media_people mp on c.entity = 'media_guest' and mp.media_id = (coalesce(c.after, c.before) ->> 'media_id')::uuid
       join people p on p.id = mp.person_id
     )
     -- Text stránky (body) môže mať stovky kB; história ukáže len, že sa zmenil.
     select c.id, c.at, a.legacy_id as author_id, c.entity, c.entity_id, c.action,
            case when c.before ? 'body' then c.before || '{"body": true}' else c.before end as before,
            case when c.after ? 'body' then c.after || '{"body": true}' else c.after end as after,
            c.reverts_id, c.reverted_at,
            array_remove(array_agg(distinct r.legacy_id), null) as people
     from changes c
     left join people a on a.id = c.author_person_id
     left join related r on r.id = c.id
     group by c.id, a.legacy_id
     having $1::int is null or $1 = any(array_agg(r.legacy_id))
     order by c.at desc, c.id desc
     limit $2`,
    [filter.personId ?? null, filter.limit ?? 200],
  );
  return rows.map((row) => ({
    id: Number(row.id),
    at: row.at.toISOString(),
    authorId: row.author_id,
    entity: row.entity,
    entityId: row.entity_id,
    action: row.action,
    before: row.before,
    after: row.after,
    revertsId: row.reverts_id === null ? null : Number(row.reverts_id),
    revertedAt: row.reverted_at?.toISOString() ?? null,
    people: row.people ?? [],
  }));
}

/** Poznámky s „doplniť“ / „overiť“ pre návrhy, čo hľadať v archívoch (poznámky inak v grafe nie sú). */
export async function getFlaggedNotes(): Promise<Map<number, string>> {
  const rows = await query<{ id: number; notes: string }>(
    "select legacy_id as id, notes from live_people where notes ~* '(doplni|overi)'",
  );
  return new Map(rows.map((row) => [row.id, row.notes]));
}

export type EditablePerson = {
  uuid: string;
  values: Record<string, string>;
  partnerships: { id: string; partnerId: number; kind: PartnershipKind; weddingText: string; weddingPlace: string }[];
};

/** Všetky polia osoby pre formulár „Doplniť údaje“ (prázdne ako ""). */
export async function getEditablePerson(legacyId: number): Promise<EditablePerson | null> {
  const [row] = await query<Record<string, string | null>>(
    `select id, title, given_name, surname, birth_surname, gender, birth_text, birth_place, residence, occupation,
            phone, email, death_text, death_place, burial_place, notes
     from live_people where legacy_id = $1`,
    [legacyId],
  );
  if (!row) return null;
  const partnerships = await query<{ id: string; partner_id: number; kind: PartnershipKind; wedding_text: string | null; wedding_place: string | null }>(
    `select pa.id, other.legacy_id as partner_id, pa.kind, pa.wedding_text, pa.wedding_place
     from partnerships pa
     join live_people other on other.id = case when pa.person_a_id = $1 then pa.person_b_id else pa.person_a_id end
     where $1 in (pa.person_a_id, pa.person_b_id)`,
    [row.id],
  );
  const { id, ...values } = row;
  return {
    uuid: id!,
    values: Object.fromEntries(Object.entries(values).map(([key, value]) => [key, value ?? ""])),
    partnerships: partnerships.map((item) => ({
      id: item.id,
      partnerId: item.partner_id,
      kind: item.kind,
      weddingText: item.wedding_text ?? "",
      weddingPlace: item.wedding_place ?? "",
    })),
  };
}

/** uuid → legacy_id, aby história vedela pomenovať osoby v zmenených väzbách (otec, matka, partner). */
export async function getPersonUuidMap(): Promise<Map<string, number>> {
  const rows = await query<{ id: string; legacy_id: number }>("select id, legacy_id from people");
  return new Map(rows.map((row) => [row.id, row.legacy_id]));
}

/** Názvy médií pre históriu zmien (bez označených osôb a ostatných stĺpcov). */
export async function getMediaTitles(): Promise<Map<string, { title: string; kind: string }>> {
  const rows = await query<{ id: string; title: string; kind: string }>("select id, title, kind from media");
  return new Map(rows.map((row) => [row.id, { title: row.title, kind: row.kind }]));
}

export type PageContent = {
  slug: string;
  title: string;
  body: JSONContent;
  /** Id poslednej zmeny stránky (0 = ešte neupravená) – editor ho pošle späť a server odhalí súbežnú úpravu. */
  version: number;
  updatedAt: string | null;
  /** legacy_id autora poslednej zmeny. */
  updatedBy: number | null;
};

/** Stránka a jej posledná zmena; zmena môže existovať aj bez stránky (vrátené založenie príbehu). */
async function loadPage(slug: string) {
  const [row] = await query<{
    title: string | null;
    body: JSONContent | null;
    change_id: string | null;
    at: Date | null;
    author_id: number | null;
  }>(
    `select p.title, p.body, c.id as change_id, c.at, a.legacy_id as author_id
     from (select $1::text as id) s
     left join pages p on p.id = s.id
     left join lateral (
       select id, at, author_person_id from changes
       where entity = 'page' and entity_id = s.id
       order by id desc limit 1
     ) c on true
     left join people a on a.id = c.author_person_id`,
    [slug],
  );
  return row;
}

export async function getPage(slug: string): Promise<PageContent | null> {
  const row = await loadPage(slug);
  if (row.title === null || row.body === null) return null;
  return {
    slug,
    title: row.title,
    body: row.body,
    version: Number(row.change_id ?? 0),
    updatedAt: row.at?.toISOString() ?? null,
    updatedBy: row.author_id,
  };
}

/** Príbeh osoby; kým ho nikto nenapísal, prázdny dokument s verziou poslednej zmeny (0 = žiadna). */
export async function getPersonStory(personUuid: string): Promise<PageContent> {
  const slug = personStorySlug(personUuid);
  const row = await loadPage(slug);
  return {
    slug,
    title: row.title ?? STORY_TITLE,
    body: row.body ?? EMPTY_PAGE_BODY,
    version: Number(row.change_id ?? 0),
    updatedAt: row.at?.toISOString() ?? null,
    updatedBy: row.author_id,
  };
}

/** Názvy stránok pre históriu zmien. */
export async function getPageTitles(): Promise<Map<string, string>> {
  const rows = await query<{ id: string; title: string }>("select id, title from pages");
  return new Map(rows.map((row) => [row.id, row.title]));
}

/** Mená zmazaných (skrytých) osôb – história ich potrebuje pomenovať a ponúknuť obnovenie. */
export async function getHiddenPeopleNames(): Promise<Map<number, string>> {
  const rows = await query<{ id: number; name: string }>(
    "select legacy_id as id, trim(concat_ws(' ', nullif(given_name, ''), nullif(surname, ''))) as name from people where deleted_at is not null",
  );
  return new Map(rows.map((row) => [row.id, row.name || "bez mena"]));
}

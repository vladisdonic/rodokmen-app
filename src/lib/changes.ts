import "server-only";
import type { Tx } from "./db";
import { UserError } from "./errors";

export type Entity = "person" | "partnership" | "media" | "media_people" | "media_guest" | "page";

type Row = Record<string, unknown>;

/**
 * Sledované stĺpce každej entity. `context` sa ukladá do histórie vždy (aby sa dala zmena
 * priradiť k osobám), aj keď sa nemenil.
 */
const ENTITIES: Record<Entity, { table: string; columns: string[]; context: string[] }> = {
  person: {
    table: "people",
    columns: [
      "legacy_id", "title", "given_name", "surname", "birth_surname", "gender", "birth_text", "birth_place",
      "residence", "occupation", "phone", "email", "death_text", "death_place", "burial_place", "notes",
      "father_id", "mother_id", "portrait_media_id", "deleted_at", "deleted_reason",
    ],
    context: [],
  },
  partnership: {
    table: "partnerships",
    columns: ["person_a_id", "person_b_id", "kind", "wedding_text", "wedding_place"],
    context: ["person_a_id", "person_b_id"],
  },
  media: {
    table: "media",
    columns: [
      "person_id", "kind", "title", "storage_key", "folder", "year", "place", "source", "doc_type", "transcript",
      "content_type", "thumb_key", "created_by",
    ],
    context: [],
  },
  // x, y, w, h = rámček okolo tváre (podiel rozmerov fotky), null = bez polohy.
  media_people: {
    table: "media_people",
    columns: ["media_id", "person_id", "x", "y", "w", "h"],
    context: ["media_id", "person_id"],
  },
  // Niekto mimo rodokmeňa označený na fotke s poznámkou.
  media_guest: {
    table: "media_guests",
    columns: ["media_id", "label", "x", "y", "w", "h"],
    context: ["media_id"],
  },
  // person_id je len pri príbehu osoby (inak null); v kontexte, aby sa zmena ukázala v histórii osoby.
  page: { table: "pages", columns: ["title", "body", "person_id"], context: ["person_id"] },
};

/** Stĺpce, ktoré smie meniť formulár (nie kľúče a väzby na súbory). */
export const EDITABLE: Record<Entity, string[]> = {
  person: ENTITIES.person.columns.filter((column) => !["legacy_id", "portrait_media_id", "deleted_at", "deleted_reason"].includes(column)),
  partnership: ["kind", "wedding_text", "wedding_place"],
  media: ["title", "folder", "year", "place", "source", "doc_type", "transcript"],
  media_people: [],
  media_guest: [],
  page: ["title", "body"],
};

const quote = (column: string) => `"${column}"`;

function keyWhere(entity: Entity, id: string, offset = 1) {
  if (entity === "media_people") {
    const [mediaId, personId] = id.split(":");
    return { sql: `media_id = $${offset} and person_id = $${offset + 1}`, values: [mediaId, personId] };
  }
  return { sql: `id = $${offset}`, values: [id] };
}

async function selectRow(tx: Tx, entity: Entity, id: string, lock = false) {
  const { table, columns } = ENTITIES[entity];
  const where = keyWhere(entity, id);
  const [row] = await tx.query<Row>(
    `select ${columns.map(quote).join(", ")} from ${table} where ${where.sql}${lock ? " for update" : ""}`,
    where.values,
  );
  return row ?? null;
}

async function record(
  tx: Tx,
  change: { entity: Entity; entityId: string; action: "create" | "update" | "delete"; before: Row | null; after: Row | null },
  authorId: string | null,
  revertsId: number | null = null,
) {
  const [row] = await tx.query<{ id: string }>(
    `insert into changes (author_person_id, entity, entity_id, action, before, after, reverts_id)
     values ($1, $2, $3, $4, $5, $6, $7) returning id`,
    [authorId, change.entity, change.entityId, change.action, change.before, change.after, revertsId],
  );
  return Number(row.id);
}

export async function insertRow(tx: Tx, entity: Entity, values: Row, authorId: string | null, revertsId: number | null = null) {
  const { table, columns } = ENTITIES[entity];
  const keys = Object.keys(values).filter((key) => columns.includes(key) || key === "id");
  const [inserted] = await tx.query<{ key: string }>(
    `insert into ${table} (${keys.map(quote).join(", ")})
     values (${keys.map((_, position) => `$${position + 1}`).join(", ")})
     returning ${entity === "media_people" ? "media_id || ':' || person_id" : "id::text"} as key`,
    keys.map((key) => values[key]),
  );
  const after = await selectRow(tx, entity, inserted.key);
  await record(tx, { entity, entityId: inserted.key, action: "create", before: null, after }, authorId, revertsId);
  return inserted.key;
}

/** Zmení len stĺpce, ktoré sa naozaj líšia; bez rozdielu nič nezapíše. */
export async function updateRow(
  tx: Tx,
  entity: Entity,
  id: string,
  patch: Row,
  authorId: string | null,
  revertsId: number | null = null,
) {
  const { table, columns, context } = ENTITIES[entity];
  const current = await selectRow(tx, entity, id, true);
  if (!current) throw new UserError("Záznam už neexistuje.");
  const changed = Object.keys(patch).filter(
    (key) => columns.includes(key) && JSON.stringify(current[key] ?? null) !== JSON.stringify(patch[key] ?? null),
  );
  if (changed.length === 0) return false;

  const where = keyWhere(entity, id, changed.length + 1);
  await tx.query(
    `update ${table} set ${changed.map((key, position) => `${quote(key)} = $${position + 1}`).join(", ")} where ${where.sql}`,
    [...changed.map((key) => patch[key]), ...where.values],
  );
  const pick = (source: Row) => Object.fromEntries([...context, ...changed].map((key) => [key, source[key] ?? null]));
  await record(tx, { entity, entityId: id, action: "update", before: pick(current), after: pick({ ...current, ...patch }) }, authorId, revertsId);
  return true;
}

export async function deleteRow(tx: Tx, entity: Entity, id: string, authorId: string | null, revertsId: number | null = null) {
  const { table } = ENTITIES[entity];
  const before = await selectRow(tx, entity, id, true);
  if (!before) return false;
  const where = keyWhere(entity, id);
  await tx.query(`delete from ${table} where ${where.sql}`, where.values);
  // Odznačená osoba nemôže mať fotku ako ilustračný obrázok. Výber sa zruší v rámci tej istej zmeny
  // (`portrait` v before), aby ho vrátenie odznačenia obnovilo a nedal sa vrátiť samostatne.
  if (entity === "media_people") {
    const cleared = await tx.query(
      "update people set portrait_media_id = null where id = $1 and portrait_media_id = $2 returning id",
      [before.person_id, before.media_id],
    );
    if (cleared.length > 0) before.portrait = true;
  }
  await record(tx, { entity, entityId: id, action: "delete", before, after: null }, authorId, revertsId);
  return true;
}

/**
 * Zmazanie osoby alebo súboru by v databáze kaskádou odstránilo aj partnerstvá, deti a označenia
 * bez záznamu v histórii (a tie by sa už nedali obnoviť). Preto najprv treba vrátiť tie zmeny.
 */
async function assertNoDependents(tx: Tx, entity: Entity, id: string) {
  if (entity === "person") {
    const [row] = await tx.query<{ partners: number; children: number; tags: number; story: number }>(
      `select
         (select count(*) from partnerships where $1 in (person_a_id, person_b_id))::int as partners,
         (select count(*) from people where father_id = $1 or mother_id = $1)::int as children,
         (select count(*) from media_people where person_id = $1)::int as tags,
         (select count(*) from pages where person_id = $1)::int as story`,
      [id],
    );
    if (row && (row.partners || row.children || row.tags || row.story)) {
      throw new UserError("Osoba už má ďalšie väzby (partnera, deti, fotky alebo príbeh). Najprv vráťte tie zmeny.");
    }
  } else if (entity === "media") {
    const [row] = await tx.query<{ tags: number }>(
      `select (select count(*) from media_people where media_id = $1)::int
            + (select count(*) from media_guests where media_id = $1)::int as tags`,
      [id],
    );
    if (row?.tags) throw new UserError("Na súbore sú označené osoby. Najprv vráťte ich označenie.");
  }
}

/** Vrátenie zmeny je nová zmena v histórii (s odkazom na pôvodnú), pôvodná sa označí ako vrátená. */
export async function revert(tx: Tx, changeId: number, authorId: string | null) {
  const [change] = await tx.query<{
    entity: Entity;
    entity_id: string;
    action: "create" | "update" | "delete";
    before: Row | null;
    after: Row | null;
    reverted_at: Date | null;
  }>("select entity, entity_id, action, before, after, reverted_at from changes where id = $1 for update", [changeId]);
  if (!change) throw new UserError("Zmena neexistuje.");
  if (change.reverted_at) throw new UserError("Táto zmena už bola vrátená.");

  // Text stránky je jedno pole – vrátenie staršej zmeny (aj založenia či zmazania príbehu osoby)
  // by zmazalo alebo prepísalo všetky neskoršie úpravy.
  if (change.entity === "page") {
    const [newer] = await tx.query(
      "select 1 from changes where entity = 'page' and entity_id = $1 and id > $2 limit 1",
      [change.entity_id, changeId],
    );
    if (newer) throw new UserError("Stránka má novšie úpravy. Vrátiť sa dá len posledná zmena.");
  }

  if (change.action === "update") {
    const { context } = ENTITIES[change.entity];
    const patch = Object.fromEntries(Object.entries(change.before ?? {}).filter(([key]) => !context.includes(key)));
    await updateRow(tx, change.entity, change.entity_id, patch, authorId, changeId);
  } else if (change.action === "create") {
    await assertNoDependents(tx, change.entity, change.entity_id);
    await deleteRow(tx, change.entity, change.entity_id, authorId, changeId);
  } else {
    const values = { ...change.before };
    if (change.entity !== "media_people") values.id = change.entity_id;
    await insertRow(tx, change.entity, values, authorId, changeId);
    // Odznačenie zrušilo ilustračný obrázok – obnovíme ho, ak si osoba medzitým nevybrala iný.
    if (change.entity === "media_people" && values.portrait === true) {
      await tx.query("update people set portrait_media_id = $1 where id = $2 and portrait_media_id is null", [
        values.media_id,
        values.person_id,
      ]);
    }
  }
  await tx.query("update changes set reverted_at = now() where id = $1", [changeId]);
}

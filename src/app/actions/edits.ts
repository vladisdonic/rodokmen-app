"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath, updateTag } from "next/cache";
import { z } from "zod";
import { EDITABLE, deleteRow, insertRow, revert, updateRow } from "@/lib/changes";
import { FAMILY_GRAPH_TAG } from "@/lib/data";
import { UserError } from "@/lib/errors";
import { dateText, linkSchema, mediaSchema, optionalText, relativeSchema } from "@/lib/form-schemas";
import { parentSlots, siblingParents } from "@/lib/parents";
import { planLink, planUnlink, type LinkGraph } from "@/lib/relations";
import type { Person } from "@/lib/family";
import { displayName } from "@/lib/people";
import { DELETE_REASONS, confirmsName } from "@/lib/person-delete";
import { defaultPersonId, getViewerUuid } from "@/lib/viewer";
import { boxSchema, guestLabelSchema, type Box } from "@/lib/photo-tags";
import { query, transaction, type Tx } from "@/lib/db";
import { THUMB_TYPE, makePoster, normalizePhoto, thumbKey } from "@/lib/images";
import { isImage } from "@/lib/media";
import { LIMITS, validateUpload, videoExtension, type UploadKind } from "@/lib/media-limits";
import { STORY_TITLE, isBlankPageBody, parsePageBody, personStorySlug } from "@/lib/page-content";
import { copyObject, deleteObject, headObject, isMissingObject, presignPut, putObject } from "@/lib/storage";
import { TICKET_SECONDS, signTicket, verifyTicket } from "@/lib/upload-ticket";

export type ActionResult = { ok: true; message?: string; id?: number } | { ok: false; error: string; code?: string };

const personSchema = z.object({
  title: optionalText,
  given_name: z.string().trim().max(200).default(""),
  surname: z.string().trim().max(200).default(""),
  birth_surname: optionalText,
  gender: z.enum(["M", "Ž", ""]).transform((value) => (value === "" ? null : value)),
  birth_text: dateText,
  birth_place: optionalText,
  residence: optionalText,
  occupation: optionalText,
  phone: optionalText,
  email: optionalText.refine((value) => !value || /^\S+@\S+\.\S+$/.test(value), "E-mail nevyzerá správne."),
  death_text: dateText,
  death_place: optionalText,
  burial_place: optionalText,
  notes: optionalText,
});

const fields = (formData: FormData, keys: string[]) =>
  Object.fromEntries(keys.filter((key) => formData.has(key)).map((key) => [key, String(formData.get(key) ?? "")]));

const firstError = (error: z.ZodError) => error.issues[0]?.message ?? "Skontrolujte vyplnené údaje.";

async function personUuid(tx: Tx, legacyId: number) {
  const [row] = await tx.query<{ id: string; gender: string | null; father_id: string | null; mother_id: string | null }>(
    // Zmazaný rodič sa berie ako nezapísaný – miesto sa dá znova obsadiť.
    `select p.id, p.gender, f.id as father_id, m.id as mother_id
     from live_people p
     left join live_people f on f.id = p.father_id
     left join live_people m on m.id = p.mother_id
     where p.legacy_id = $1`,
    [legacyId],
  );
  if (!row) throw new UserError("Osoba neexistuje.");
  return row;
}

/** Spoločný obal: podpis z cookie, chyby pre používateľa, obnovenie stránok. */
async function run(work: (tx: Tx, authorId: string | null) => Promise<ActionResult | void>): Promise<ActionResult> {
  try {
    const authorId = await getViewerUuid();
    const result = await transaction((tx) => work(tx, authorId));
    updateTag(FAMILY_GRAPH_TAG);
    revalidatePath("/", "layout");
    return result ?? { ok: true };
  } catch (error) {
    if (error instanceof UserError) return { ok: false, error: error.message, code: error.code };
    console.error(error);
    return { ok: false, error: "Uloženie sa nepodarilo, skúste to znova." };
  }
}

export async function updatePerson(personId: number, _: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const parsed = personSchema.partial().safeParse(fields(formData, EDITABLE.person));
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  if (parsed.data.given_name === "" && parsed.data.surname === "") {
    return { ok: false, error: "Meno alebo priezvisko musí ostať vyplnené. Ak meno nepoznáme, napíšte „(neznámy)“." };
  }
  return run(async (tx, authorId) => {
    const person = await personUuid(tx, personId);
    const changed = await updateRow(tx, "person", person.id, parsed.data, authorId);
    return { ok: true, message: changed ? "Uložené." : "Bez zmeny." };
  });
}

const partnershipSchema = z.object({
  kind: z.enum(["marriage", "partner"]),
  wedding_text: dateText,
  wedding_place: optionalText,
});

export async function updatePartnership(partnershipId: string, _: ActionResult | null, formData: FormData): Promise<ActionResult> {
  if (!z.uuid().safeParse(partnershipId).success) return { ok: false, error: "Neplatné partnerstvo." };
  const parsed = partnershipSchema.safeParse(fields(formData, EDITABLE.partnership));
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  return run(async (tx, authorId) => {
    const changed = await updateRow(tx, "partnership", partnershipId, parsed.data, authorId);
    return { ok: true, message: changed ? "Uložené." : "Bez zmeny." };
  });
}

/** Nový rodič, súrodenec, partner alebo dieťa. Nová osoba dostane ďalšie voľné legacy_id. */
export async function addRelative(personId: number, _: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const parsed = relativeSchema.safeParse({
    ...fields(formData, ["relation", "given_name", "surname", "gender", "birth_text", "birth_place", "kind", "wedding_text", "wedding_place"]),
    other_parent: formData.get("other_parent") || undefined,
  });
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const { relation, other_parent: otherParent, kind, wedding_text: weddingText, wedding_place: weddingPlace, ...person } = parsed.data;
  const gender = relation === "father" ? "M" : relation === "mother" ? "Ž" : person.gender;

  return run(async (tx, authorId) => {
    const anchor = await personUuid(tx, personId);
    if (relation === "father" && anchor.father_id) throw new UserError("Otec je už zapísaný.");
    if (relation === "mother" && anchor.mother_id) throw new UserError("Matka je už zapísaná.");

    // Zámok, aby dve súčasné pridania nedostali rovnaké legacy_id.
    await tx.query("select pg_advisory_xact_lock(20261104)");
    const [{ next }] = await tx.query<{ next: number }>("select coalesce(max(legacy_id), 0) + 1 as next from people");

    const values: Record<string, unknown> = { ...person, gender, legacy_id: next };
    if (relation === "child") {
      const other = otherParent ? await personUuid(tx, otherParent) : null;
      Object.assign(values, parentSlots(anchor, other));
    } else if (relation === "sibling") {
      Object.assign(values, siblingParents(anchor));
    }
    const newId = await insertRow(tx, "person", values, authorId);

    if (relation === "father" || relation === "mother") {
      await updateRow(tx, "person", anchor.id, { [`${relation}_id`]: newId }, authorId);
    } else if (relation === "partner") {
      await insertRow(
        tx,
        "partnership",
        {
          person_a_id: anchor.id,
          person_b_id: newId,
          kind,
          wedding_text: kind === "marriage" ? (weddingText ?? null) : null,
          wedding_place: kind === "marriage" ? (weddingPlace ?? null) : null,
        },
        authorId,
      );
    }
    return { ok: true, message: "Pridané.", id: next };
  });
}

/**
 * Prepojí osobu s niekým, kto už v rodokmeni je (napr. matku s otcom ako manželov, alebo
 * existujúcu osobu ako otca). Kontroly sú v `planLink` nad čerstvým grafom v transakcii.
 */
export async function linkRelative(personId: number, _: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const parsed = linkSchema.safeParse({
    ...fields(formData, ["relation", "kind", "wedding_text", "wedding_place"]),
    existing: formData.get("existing") ?? undefined,
    other_parent: formData.get("other_parent") || undefined,
  });
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const { relation, existing, other_parent: otherParent, kind, wedding_text: weddingText, wedding_place: weddingPlace } = parsed.data;

  return run(async (tx, authorId) => {
    // Rovnaký zámok ako pri pridaní – dve súbežné prepojenia by inak obišli kontrolu cyklu.
    await tx.query("select pg_advisory_xact_lock(20261104)");
    const { graph, uuid } = await loadLinkGraph(tx);
    const plan = planLink(graph, personId, relation, existing, otherParent);

    if (plan.setGender) await updateRow(tx, "person", uuid(plan.setGender.id), { gender: plan.setGender.gender }, authorId);
    for (const link of plan.parentLinks) {
      await updateRow(tx, "person", uuid(link.childId), { [`${link.slot}_id`]: uuid(link.parentId) }, authorId);
    }
    if (plan.partnership) {
      await insertRow(
        tx,
        "partnership",
        {
          person_a_id: uuid(plan.partnership.a),
          person_b_id: uuid(plan.partnership.b),
          kind,
          wedding_text: kind === "marriage" ? (weddingText ?? null) : null,
          wedding_place: kind === "marriage" ? (weddingPlace ?? null) : null,
        },
        authorId,
      );
    }
    return { ok: true, message: "Prepojené.", id: existing };
  });
}

const unlinkSchema = z.object({
  relation: z.enum(["father", "mother", "partner", "child"]),
  other: z.number().int().positive(),
});

/** Zruší väzbu (rodič, dieťa, partner) – osoby ostanú, zmena sa dá vrátiť v histórii. */
export async function unlinkRelative(personId: number, input: z.input<typeof unlinkSchema>): Promise<ActionResult> {
  const parsed = unlinkSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Neplatná väzba." };
  const { relation, other } = parsed.data;
  return run(async (tx, authorId) => {
    await tx.query("select pg_advisory_xact_lock(20261104)");
    const { graph, uuid } = await loadLinkGraph(tx);
    const plan = planUnlink(graph, personId, relation, other);
    if (plan.kind === "parent") {
      await updateRow(tx, "person", uuid(plan.childId), { [`${plan.slot}_id`]: null }, authorId);
    } else {
      const [row] = await tx.query<{ id: string }>(
        "select id from partnerships where least(person_a_id, person_b_id) = least($1::uuid, $2::uuid) and greatest(person_a_id, person_b_id) = greatest($1::uuid, $2::uuid)",
        [uuid(plan.a), uuid(plan.b)],
      );
      // Vrátenie v histórii nedrží zámok – partnerstvo mohlo medzitým zmiznúť.
      if (!row) throw new UserError("Táto väzba už v rodokmeni nie je – obnovte stránku.");
      await deleteRow(tx, "partnership", row.id, authorId);
    }
    return { ok: true, message: "Odpojené." };
  });
}

const deleteSchema = z.object({
  confirmName: z.string().max(400),
  reason: z.enum(["wrong", "duplicate", "other"], { error: "Vyberte dôvod zmazania." }),
  note: z.string().trim().max(500).optional(),
});

/**
 * Zmazanie osoby = skrytie (`deleted_at`). Väzby ostávajú v databáze, takže „Vrátiť“ v histórii
 * vráti osobu celú. Meno sa overí aj na serveri – formulár sa nedá obísť jedným kliknutím.
 */
export async function deletePerson(personId: number, input: z.input<typeof deleteSchema>): Promise<ActionResult> {
  const parsed = deleteSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const { confirmName, reason, note } = parsed.data;
  if (reason === "other" && !note) return { ok: false, error: "Napíšte, prečo osobu mažete." };

  return run(async (tx, authorId) => {
    // Rovnaký zámok ako prepojenie – inak by sa niekto mohol práve pripájať k mazanej osobe.
    await tx.query("select pg_advisory_xact_lock(20261104)");
    const [person] = await tx.query<{ id: string; title: string | null; given_name: string; surname: string; gender: string | null }>(
      "select id, title, given_name, surname, gender from live_people where legacy_id = $1 for update",
      [personId],
    );
    if (!person) throw new UserError("Osoba už v rodokmeni nie je.");
    const name = displayName({ givenName: person.given_name, surname: person.surname, gender: person.gender as Person["gender"] });
    if (!confirmsName(confirmName, name)) throw new UserError(`Pre potvrdenie napíšte celé meno: ${name}.`);
    if (person.id === authorId) throw new UserError("Nemôžete zmazať osobu, ako ktorú sa práve pozeráte. Najprv sa prepnite na niekoho iného.");
    if (personId === defaultPersonId()) throw new UserError("Táto osoba je predvolený pohľad rodokmeňa a nedá sa zmazať.");

    const label = DELETE_REASONS.find((item) => item.id === reason)!.label;
    await updateRow(
      tx,
      "person",
      person.id,
      { deleted_at: new Date().toISOString(), deleted_reason: note ? `${label}: ${note}` : label },
      authorId,
    );
    return { ok: true, message: `Osoba ${name} je zmazaná z rodokmeňa.` };
  });
}

async function loadLinkGraph(tx: Tx) {
  const people = await tx.query<{ uuid: string; id: number; gender: "M" | "Ž" | null; father_id: number | null; mother_id: number | null }>(
    `select p.id as uuid, p.legacy_id as id, p.gender, f.legacy_id as father_id, m.legacy_id as mother_id
     from live_people p
     left join live_people f on f.id = p.father_id
     left join live_people m on m.id = p.mother_id`,
  );
  const partnerships = await tx.query<{ a: number; b: number }>(
    `select a.legacy_id as a, b.legacy_id as b from partnerships pa
     join live_people a on a.id = pa.person_a_id
     join live_people b on b.id = pa.person_b_id`,
  );
  const uuids = new Map(people.map((row) => [row.id, row.uuid]));
  const graph: LinkGraph = {
    people: people.map((row) => ({ id: row.id, gender: row.gender, fatherId: row.father_id, motherId: row.mother_id })),
    partnerships,
  };
  return { graph, uuid: (id: number) => uuids.get(id)! };
}

/** Označí osobu na súbore; s `box` aj miesto na fotke (pri už označenej osobe len zmení polohu). */
export async function tagPerson(mediaId: string, personId: number, box?: Box): Promise<ActionResult> {
  if (!z.uuid().safeParse(mediaId).success) return { ok: false, error: "Neplatný súbor." };
  return run(async (tx, authorId) => {
    const position = parseBox(box);
    const person = await personUuid(tx, personId);
    await assertMedia(tx, mediaId, position !== undefined);
    const [exists] = await tx.query("select 1 from media_people where media_id = $1 and person_id = $2", [mediaId, person.id]);
    if (exists) {
      if (!position) return { ok: true, message: "Už je označená." };
      await updateRow(tx, "media_people", `${mediaId}:${person.id}`, position, authorId);
      return;
    }
    await insertRow(tx, "media_people", { media_id: mediaId, person_id: person.id, ...position }, authorId);
  });
}

/**
 * Nová poloha už označenej osoby. Na rozdiel od `tagPerson` nikoho neoznačí – ak medzitým
 * označenie niekto odobral, presun skončí chybou (rovnako ako pri človeku mimo rodokmeňa).
 */
export async function setPersonBox(mediaId: string, personId: number, box: Box): Promise<ActionResult> {
  if (!z.uuid().safeParse(mediaId).success) return { ok: false, error: "Neplatný súbor." };
  return run(async (tx, authorId) => {
    const position = parseBox(box);
    const person = await personUuid(tx, personId);
    const [exists] = await tx.query("select 1 from media_people where media_id = $1 and person_id = $2", [mediaId, person.id]);
    if (!exists) throw new UserError("Označenie už neexistuje.");
    await assertMedia(tx, mediaId, true);
    await updateRow(tx, "media_people", `${mediaId}:${person.id}`, { ...position }, authorId);
  });
}

/** Niekto mimo rodokmeňa na súbore: len poznámka, voliteľne s polohou na fotke. */
export async function addGuest(mediaId: string, label: string, box?: Box): Promise<ActionResult> {
  if (!z.uuid().safeParse(mediaId).success) return { ok: false, error: "Neplatný súbor." };
  const text = guestLabelSchema.safeParse(label);
  if (!text.success) return { ok: false, error: firstError(text.error) };
  return run(async (tx, authorId) => {
    const position = parseBox(box);
    await assertMedia(tx, mediaId, position !== undefined);
    await insertRow(tx, "media_guest", { media_id: mediaId, label: text.data, ...position }, authorId);
  });
}

/** Nová poloha človeka mimo rodokmeňa na fotke. */
export async function setGuestBox(guestId: string, box: Box): Promise<ActionResult> {
  if (!z.uuid().safeParse(guestId).success) return { ok: false, error: "Neplatné označenie." };
  return run(async (tx, authorId) => {
    const position = parseBox(box);
    const [guest] = await tx.query<{ media_id: string }>("select media_id from media_guests where id = $1", [guestId]);
    if (!guest) throw new UserError("Označenie už neexistuje.");
    await assertMedia(tx, guest.media_id, true);
    await updateRow(tx, "media_guest", guestId, { ...position }, authorId);
  });
}

export async function removeGuest(guestId: string): Promise<ActionResult> {
  if (!z.uuid().safeParse(guestId).success) return { ok: false, error: "Neplatné označenie." };
  return run(async (tx, authorId) => {
    await deleteRow(tx, "media_guest", guestId, authorId);
  });
}

/** Rámček od klienta (undefined = bez polohy); neplatný skončí chybou pre používateľa. */
function parseBox(box: Box | undefined) {
  if (box === undefined) return undefined;
  const parsed = boxSchema.safeParse(box);
  if (!parsed.success) throw new UserError("Rámček nie je na fotke.");
  return parsed.data;
}

/** Súbor musí existovať; rámček (`withBox`) sa dá nakresliť len na fotku, nie na video či dokument. */
async function assertMedia(tx: Tx, mediaId: string, withBox: boolean) {
  const [row] = await tx.query<{ kind: string; content_type: string | null }>("select kind, content_type from media where id = $1", [mediaId]);
  if (!row) throw new UserError("Súbor už neexistuje.");
  if (withBox && !(row.kind === "photo" && isImage({ contentType: row.content_type }))) {
    throw new UserError("Miesto na fotke sa dá označiť len na fotke.");
  }
}

export async function untagPerson(mediaId: string, personId: number): Promise<ActionResult> {
  if (!z.uuid().safeParse(mediaId).success) return { ok: false, error: "Neplatný súbor." };
  return run(async (tx, authorId) => {
    const person = await personUuid(tx, personId);
    await deleteRow(tx, "media_people", `${mediaId}:${person.id}`, authorId);
  });
}

/** Ilustračný obrázok osoby – len fotka, na ktorej je označená. `null` vráti automatický výber. */
export async function setPortrait(personId: number, mediaId: string | null): Promise<ActionResult> {
  if (mediaId !== null && !z.uuid().safeParse(mediaId).success) return { ok: false, error: "Neplatný súbor." };
  return run(async (tx, authorId) => {
    const person = await personUuid(tx, personId);
    if (mediaId !== null) await assertPortraitPhoto(tx, mediaId, person.id);
    await updateRow(tx, "person", person.id, { portrait_media_id: mediaId }, authorId);
    return { ok: true, message: mediaId ? "Ilustračný obrázok nastavený." : "Ilustračný obrázok sa vyberie automaticky." };
  });
}

async function assertPortraitPhoto(tx: Tx, mediaId: string, personUuid: string) {
  const [row] = await tx.query(
    `select 1 from media m join media_people mp on mp.media_id = m.id
     where m.id = $1 and mp.person_id = $2 and m.kind = 'photo' and m.content_type like 'image/%'
     for share of mp`, // súbežné odznačenie počká, kým sa výber uloží, a potom ho zruší
    [mediaId, personUuid],
  );
  if (!row) throw new UserError("Ilustračný obrázok musí byť fotka, na ktorej je osoba označená.");
}

export async function updateMedia(mediaId: string, _: ActionResult | null, formData: FormData): Promise<ActionResult> {
  if (!z.uuid().safeParse(mediaId).success) return { ok: false, error: "Neplatný súbor." };
  const parsed = mediaSchema.safeParse(fields(formData, EDITABLE.media));
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  return run(async (tx, authorId) => {
    const changed = await updateRow(tx, "media", mediaId, parsed.data, authorId);
    return { ok: true, message: changed ? "Uložené." : "Bez zmeny." };
  });
}

type MediaFields = z.output<typeof mediaSchema>;

/** Spoločné polia nahrávania (fotka, video, dokument): údaje z formulára a označené osoby. */
function uploadFields(formData: FormData): { ok: true; fields: MediaFields; people: number[] } | { ok: false; error: string } {
  const parsed = mediaSchema.safeParse(fields(formData, EDITABLE.media));
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const people = z
    .array(z.coerce.number().int().positive())
    .max(30)
    .safeParse(formData.getAll("people"));
  if (!people.success) return { ok: false, error: "Neplatné osoby." };
  return { ok: true, fields: parsed.data, people: people.data };
}

const mediaExists = async (id: string) => (await query("select 1 from media where id = $1", [id])).length > 0;

/** Zmaže súbory, ku ktorým sa záznam neuloží (chyba pri mazaní sa len zaloguje). */
const discard = (...keys: (string | null)[]) =>
  Promise.all(keys.filter((key) => key !== null).map((key) => deleteObject(key).catch((error) => console.error(error))));

/**
 * Záznam nahratého súboru s označenými osobami; pri fotke prípadne aj ilustračný obrázok.
 * Ak sa záznam neuloží, zmaže súbory z bucketu – nikto by ich nenašiel.
 */
async function insertUploaded(
  row: { id: string; kind: UploadKind; title: string; storageKey: string; contentType: string; thumbKey: string | null },
  data: MediaFields,
  people: number[],
  portraitFor?: number,
): Promise<ActionResult> {
  const result = await run(async (tx, authorId) => {
    const tagged = await tx.query<{ id: string; legacy_id: number }>(
      "select id, legacy_id from live_people where legacy_id = any($1::int[])",
      [people],
    );
    await insertRow(
      tx,
      "media",
      {
        id: row.id,
        kind: row.kind,
        title: data.title ?? row.title,
        storage_key: row.storageKey,
        content_type: row.contentType,
        thumb_key: row.thumbKey,
        folder: data.folder ?? null,
        year: data.year ?? null,
        place: data.place ?? null,
        source: data.source ?? null,
        doc_type: row.kind === "document" ? (data.doc_type ?? "other") : null,
        transcript: data.transcript ?? null,
        person_id: tagged[0]?.id ?? null,
        created_by: authorId,
      },
      authorId,
    );
    for (const person of tagged) await insertRow(tx, "media_people", { media_id: row.id, person_id: person.id }, authorId);
    // Osoba, ktorá medzitým zmizla, sa preskočí rovnako ako pri označení.
    const portraitPerson = tagged.find((person) => person.legacy_id === portraitFor);
    if (portraitPerson) await updateRow(tx, "person", portraitPerson.id, { portrait_media_id: row.id }, authorId);
    return { ok: true, message: "Nahrané." };
  });
  // Záznam s týmto id medzitým uložilo súbežné volanie – súbory patria jemu, nemazať.
  if (!result.ok && !(await mediaExists(row.id))) await discard(row.storageKey, row.thumbKey);
  return result;
}

/**
 * Fotka alebo dokument, jeden súbor na volanie. Klient fotku pred odoslaním zmenší (aj HEIC),
 * server ju znova normalizuje cez sharp (JPEG bez EXIF/GPS) a hneď vyrobí WebP náhľad.
 * PDF ostáva PDF. Video ide cez `requestVideoUpload` + `finishVideoUpload`.
 */
export async function uploadMedia(_: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Vyberte súbor." };
  const kind = formData.get("kind") === "document" ? "document" : "photo";
  const checked = validateUpload(kind, file, LIMITS.actionFile);
  if (!checked.ok) return checked;
  const input = uploadFields(formData);
  if (!input.ok) return input;
  // Osoba, ktorej sa fotka nastaví ako ilustračný obrázok – musí byť medzi označenými.
  const portraitFor = kind === "photo" ? Number(formData.get("portrait_for")) : undefined;

  const id = randomUUID();
  const isPdf = checked.type === "application/pdf";
  const contentType = isPdf ? "application/pdf" : "image/jpeg";
  const key = `${kind === "photo" ? "photos" : "documents"}/${id}.${isPdf ? "pdf" : "jpg"}`;
  const thumb = isPdf ? null : thumbKey(id);
  let files: [string, Buffer, string][];
  try {
    const original = Buffer.from(await file.arrayBuffer());
    if (isPdf) files = [[key, original, contentType]];
    else {
      const photo = await normalizePhoto(original);
      files = [[key, photo.body, contentType], [thumb!, photo.thumb, THUMB_TYPE]];
    }
  } catch (error) {
    if (/pixel limit/i.test(String(error))) return { ok: false, error: "Obrázok má príliš veľa pixelov. Zmenšite ho a skúste znova." };
    // Typicky HEIC, ktorý prehliadač neprekonvertoval – sharp ho bez HEVC nedekóduje.
    return { ok: false, error: "Tento formát obrázka nevieme spracovať. Uložte ho ako JPEG alebo PNG a skúste znova." };
  }
  try {
    await Promise.all(files.map(([fileKey, body, type]) => putObject(fileKey, body, type)));
  } catch (error) {
    console.error(error);
    await discard(key, thumb);
    return { ok: false, error: "Súbor sa nepodarilo uložiť, skúste to znova." };
  }

  return insertUploaded(
    { id, kind, title: file.name, storageKey: key, contentType, thumbKey: thumb },
    input.fields,
    input.people,
    portraitFor,
  );
}

export type VideoUploadTicket = { ok: true; url: string; ticket: string; type: string } | { ok: false; error: string };

const videoKey = (id: string, type: string) => `videos/${id}.${videoExtension(type)}`;
/**
 * Prehliadač nahráva do dočasného kľúča; na finálny ho presunie až overenie. Opakovaný PUT
 * na ešte platnú URL tak nič uložené neprepíše a nedokončené nahrávania sú pod `uploads/`.
 */
const stagingKey = (id: string, type: string) => `uploads/${id}.${videoExtension(type)}`;

/**
 * Prvý krok nahrania videa: overí formát, veľkosť aj polia formulára (aby video po nahratí
 * nezostalo bez záznamu kvôli chybe vo formulári) a vráti podpísanú URL, kam prehliadač
 * pošle súbor priamo (cez funkciu by neprešiel – limit 4,5 MB), a lístok na dokončenie.
 */
export async function requestVideoUpload(formData: FormData): Promise<VideoUploadTicket> {
  const file = { name: String(formData.get("name") ?? ""), type: String(formData.get("type") ?? ""), size: Number(formData.get("size")) };
  const checked = validateUpload("video", file);
  if (!checked.ok) return checked;
  const input = uploadFields(formData);
  if (!input.ok) return input;
  const id = randomUUID();
  try {
    return {
      ok: true,
      url: await presignPut(stagingKey(id, checked.type), checked.type, file.size),
      ticket: signTicket({ id, type: checked.type, size: file.size, exp: Math.floor(Date.now() / 1000) + TICKET_SECONDS }),
      type: checked.type,
    };
  } catch (error) {
    console.error(error);
    return { ok: false, error: "Nahrávanie videa sa nepodarilo pripraviť, skúste to znova." };
  }
}

/**
 * Druhý krok: video je v úložisku. Prijme len video z lístka, ktorý vydal server, a len kým
 * k nemu ešte nie je záznam – inak by cudzie id prepísalo či zmazalo existujúce video.
 * Overí objekt (typ, presná veľkosť), uloží poster zo snímky z prehliadača a zapíše záznam.
 */
export async function finishVideoUpload(_: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const ticket = verifyTicket(String(formData.get("ticket") ?? ""));
  if (!ticket) return { ok: false, error: "Nahrávanie videa vypršalo alebo je neplatné, skúste to znova." };
  const { id, type, size } = ticket;
  const staging = stagingKey(id, type);
  const input = uploadFields(formData);
  if (!input.ok) {
    await discard(staging);
    return input;
  }
  if (await mediaExists(id)) return { ok: false, error: "Toto video je už uložené." };
  const key = videoKey(id, type);

  try {
    const head = await headObject(staging);
    if (head.ContentType !== type || head.ContentLength !== size) {
      await discard(staging);
      return { ok: false, error: "Video sa nenahralo celé alebo v inom formáte, skúste to znova." };
    }
    await copyObject(staging, key);
  } catch (error) {
    if (!isMissingObject(error)) console.error(error);
    return { ok: false, error: "Video sa do úložiska nenahralo, skúste to znova." };
  }
  await discard(staging);

  // Bez posteru video ostane (v mriežke ikona ▶); chybný poster nahrávanie nezhodí.
  let posterKey: string | null = null;
  const poster = formData.get("poster");
  if (poster instanceof File && poster.size > 0 && validateUpload("photo", poster, LIMITS.actionFile).ok) {
    try {
      const posterBody = await makePoster(Buffer.from(await poster.arrayBuffer()));
      posterKey = thumbKey(id);
      await putObject(posterKey, posterBody, THUMB_TYPE);
    } catch (error) {
      posterKey = null;
      console.error(error);
    }
  }

  const name = String(formData.get("name") ?? "").trim().slice(0, 300) || "Video";
  return insertUploaded({ id, kind: "video", title: name, storageKey: key, contentType: type, thumbKey: posterKey }, input.fields, input.people);
}

const pageSchema = z.object({
  slug: z.string().regex(/^[a-z0-9-]{1,60}$/),
  version: z.number().int().nonnegative(),
  title: z.string().trim().min(1, "Nadpis nesmie byť prázdny.").max(200),
  /** Tiptap JSON ako text. */
  body: z.string(),
});

/**
 * Uloží textovú stránku. `version` je id poslednej zmeny, ktorú editor videl – ak medzitým pribudla
 * ďalšia (úprava alebo vrátenie), neprepíšeme ju.
 */
export async function updatePage(slug: string, input: Omit<z.input<typeof pageSchema>, "slug">): Promise<ActionResult> {
  const parsed = pageSchema.safeParse({ ...input, slug });
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const { version, title } = parsed.data;
  const body = safeParsePageBody(parsed.data.body);
  if ("error" in body) return { ok: false, error: body.error };

  return run(async (tx, authorId) => {
    const page = await lockPage(tx, slug, version, body.value);
    if (!page) throw new UserError("Stránka neexistuje.");
    // jsonb porovnáme v databáze (poradie kľúčov sa po uložení môže líšiť).
    const patch = { ...(page.title !== title && { title }), ...(!page.same_body && { body: body.value }) };
    const changed = await updateRow(tx, "page", slug, patch, authorId);
    return { ok: true, message: changed ? "Uložené." : "Bez zmeny." };
  });
}

const storySchema = pageSchema.pick({ version: true, body: true });

/** Uloží príbeh osoby; pri prvom uložení stránku založí (zmena „pridal príbeh“, dá sa vrátiť). */
export async function savePersonStory(personId: number, input: z.input<typeof storySchema>): Promise<ActionResult> {
  const parsed = storySchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const body = safeParsePageBody(parsed.data.body);
  if ("error" in body) return { ok: false, error: body.error };

  return run(async (tx, authorId) => {
    const person = await personUuid(tx, personId);
    // Zámok osoby: dvaja naraz by inak obaja zakladali tú istú stránku.
    await tx.query("select 1 from people where id = $1 for update", [person.id]);
    const slug = personStorySlug(person.id);
    const page = await lockPage(tx, slug, parsed.data.version, body.value);
    if (page) {
      const changed = !page.same_body && (await updateRow(tx, "page", slug, { body: body.value }, authorId));
      return { ok: true, message: changed ? "Uložené." : "Bez zmeny." };
    }
    if (isBlankPageBody(body.value)) return { ok: true, message: "Bez zmeny." };
    await insertRow(tx, "page", { id: slug, person_id: person.id, title: STORY_TITLE, body: body.value }, authorId);
    return { ok: true, message: "Uložené." };
  });
}

function safeParsePageBody(input: string): { value: ReturnType<typeof parsePageBody> } | { error: string } {
  try {
    return { value: parsePageBody(input) };
  } catch (error) {
    if (error instanceof UserError) return { error: error.message };
    throw error;
  }
}

/**
 * Zamkne stránku a overí, že ju od otvorenia editora (`version` = id poslednej zmeny) nikto nezmenil.
 * Vráti null, ak stránka neexistuje.
 */
async function lockPage(tx: Tx, slug: string, version: number, body: unknown) {
  const [page] = await tx.query<{ title: string; same_body: boolean }>(
    "select title, body = $2::jsonb as same_body from pages where id = $1 for update",
    [slug, JSON.stringify(body)],
  );
  const [latest] = await tx.query<{ id: string | null }>(
    "select max(id) as id from changes where entity = 'page' and entity_id = $1",
    [slug],
  );
  if (Number(latest?.id ?? 0) !== version) {
    throw new UserError(
      "Stránku medzitým uložil niekto iný. Vaše úpravy ostali v editore – skopírujte si ich, obnovte stránku a doplňte ich znova.",
      "conflict",
    );
  }
  return page ?? null;
}

export async function revertChange(changeId: number): Promise<ActionResult> {
  if (!Number.isInteger(changeId) || changeId <= 0) return { ok: false, error: "Neplatná zmena." };
  return run(async (tx, authorId) => {
    await revert(tx, changeId, authorId);
    return { ok: true, message: "Zmena je vrátená." };
  });
}


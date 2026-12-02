import fs from "node:fs";
import pg from "pg";
import { loadEnv, readSheetPeople } from "./lib/osoby-sheet.mjs";

const { Client } = pg;

loadEnv(".env.local");

const csv = fs.readFileSync(new URL("../data/osoby.csv", import.meta.url), "utf8");
const people = readSheetPeople(csv).map(({ sheetId, fatherSheetId, motherSheetId, partnerSheetId, ...person }) => ({
  ...person,
  legacyId: sheetId,
  fatherLegacyId: fatherSheetId,
  motherLegacyId: motherSheetId,
  partnerLegacyId: partnerSheetId,
}));

const client = new Client({ connectionString: process.env.DATABASE_URL_UNPOOLED });
await client.connect();

try {
  await client.query("begin");
  await client.query("truncate table partnerships, media, people restart identity cascade");

  for (const person of people) {
    await client.query(
      `insert into people (
        legacy_id, title, given_name, surname, birth_surname, gender,
        birth_text, birth_place, residence, occupation, phone, email,
        death_text, death_place, burial_place, notes
      ) values (
        $1,$2,$3,$4,$5,$6,
        $7,$8,$9,$10,$11,$12,
        $13,$14,$15,$16
      )`,
      [
        person.legacyId,
        person.title,
        person.givenName,
        person.surname,
        person.birthSurname,
        person.gender,
        person.birthText,
        person.birthPlace,
        person.residence,
        person.occupation,
        person.phone,
        person.email,
        person.deathText,
        person.deathPlace,
        person.burialPlace,
        person.notes,
      ],
    );
  }

  const { rows: idRows } = await client.query("select id, legacy_id from people");
  const idByLegacy = new Map(idRows.map((row) => [row.legacy_id, row.id]));

  let missingParents = 0;
  for (const person of people) {
    const fatherId = person.fatherLegacyId === null ? null : idByLegacy.get(person.fatherLegacyId);
    const motherId = person.motherLegacyId === null ? null : idByLegacy.get(person.motherLegacyId);
    if (person.fatherLegacyId !== null && !fatherId) missingParents += 1;
    if (person.motherLegacyId !== null && !motherId) missingParents += 1;
    if (!fatherId && !motherId) continue;
    await client.query(
      "update people set father_id = $2, mother_id = $3 where legacy_id = $1",
      [person.legacyId, fatherId ?? null, motherId ?? null],
    );
  }

  const pairs = new Map();
  let missingPartners = 0;
  for (const person of people) {
    if (person.partnerLegacyId === null) continue;
    if (!idByLegacy.has(person.partnerLegacyId)) {
      missingPartners += 1;
      continue;
    }
    const [low, high] =
      person.legacyId < person.partnerLegacyId
        ? [person.legacyId, person.partnerLegacyId]
        : [person.partnerLegacyId, person.legacyId];
    const key = `${low}:${high}`;
    const current = pairs.get(key) ?? {
      low,
      high,
      weddingText: null,
      weddingPlace: null,
      partnerNote: false,
    };
    if (!current.weddingText && person.weddingText) current.weddingText = person.weddingText;
    if (!current.weddingPlace && person.weddingPlace) current.weddingPlace = person.weddingPlace;
    // Partnerstvo bez sobáša je v hárku len v poznámke („Partnerka Martina (ID 64)“).
    if (/^partner(ka)?\b/i.test(person.notes ?? "")) current.partnerNote = true;
    pairs.set(key, current);
  }

  for (const pair of pairs.values()) {
    await client.query(
      `insert into partnerships (person_a_id, person_b_id, wedding_text, wedding_place, kind)
       values ($1, $2, $3, $4, $5)`,
      [
        idByLegacy.get(pair.low),
        idByLegacy.get(pair.high),
        pair.weddingText,
        pair.weddingPlace,
        pair.partnerNote && !pair.weddingText ? "partner" : "marriage",
      ],
    );
  }

  await client.query("commit");

  const { rows } = await client.query(`
    select
      (select count(*) from people) as people,
      (select count(*) from partnerships) as partnerships,
      (select count(*) from people where father_id is not null) as with_father,
      (select count(*) from people where mother_id is not null) as with_mother
  `);
  console.log(
    JSON.stringify({
      imported: people.length,
      ...rows[0],
      missingParents,
      missingPartners,
    }),
  );
} catch (error) {
  await client.query("rollback");
  throw error;
} finally {
  await client.end();
}

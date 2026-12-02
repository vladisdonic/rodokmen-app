// Pripojí ďalší hárok Osoby (iná vetva rodiny) k existujúcemu stromu bez mazania.
//
//   node scripts/merge-osoby.mjs data/dalsi-hlavny-osoby.csv --map scripts/import-maps/mapa.json          # nanečisto
//   node scripts/merge-osoby.mjs data/dalsi-hlavny-osoby.csv --map scripts/import-maps/mapa.json --write  # zápis
//
// Databáza vyhráva: z hárku sa doplnia len prázdne polia a chýbajúce väzby, rozpory sa vypíšu.
// Zápis ide aj do histórie zmien (bez autora), takže sa dá vrátiť na stránke História.
// Mapa ID z hárku → legacy_id sa po zápise uloží, opakovaný import tak trafí tie isté osoby.
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import pg from "pg";
import { PERSON_FIELDS, planMerge } from "./lib/merge-plan.mjs";
import { loadEnv, readSheetPeople } from "./lib/osoby-sheet.mjs";

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: { map: { type: "string" }, write: { type: "boolean", default: false } },
});
const [csvPath] = positionals;
if (!csvPath || !options.map) {
  console.error("Použitie: node scripts/merge-osoby.mjs <osoby.csv> --map <mapa.json> [--write]");
  process.exit(2);
}

const root = path.resolve(import.meta.dirname, "..");
loadEnv(path.join(root, ".env.local"));
if (!process.env.DATABASE_URL_UNPOOLED) throw new Error("Chýba DATABASE_URL_UNPOOLED");

const sheet = readSheetPeople(fs.readFileSync(csvPath, "utf8"));
const map = fs.existsSync(options.map) ? JSON.parse(fs.readFileSync(options.map, "utf8")) : {};

const PERSON_COLUMNS = ["legacy_id", ...PERSON_FIELDS.map(([, column]) => column), "father_id", "mother_id"];
const PARTNERSHIP_COLUMNS = ["person_a_id", "person_b_id", "kind", "wedding_text", "wedding_place"];
// Kontakty a adresy do terminálu nevypisujeme.
const PRIVATE = new Set(["phone", "email", "residence"]);
const show = (column, value) => (PRIVATE.has(column) ? "(vyplnené)" : JSON.stringify(value));

const client = new pg.Client({
  connectionString: process.env.DATABASE_URL_UNPOOLED.replace("sslmode=require", "sslmode=verify-full"),
});
await client.connect();

async function record(entity, entityId, action, before, after) {
  await client.query(
    `insert into changes (author_person_id, entity, entity_id, action, before, after)
     values (null, $1, $2, $3, $4, $5)`,
    [entity, entityId, action, before, after],
  );
}

async function insert(table, entity, columns, values) {
  const keys = ["id", ...columns];
  await client.query(
    `insert into ${table} (${keys.map((key) => `"${key}"`).join(", ")})
     values (${keys.map((_, i) => `$${i + 1}`).join(", ")})`,
    keys.map((key) => values[key] ?? null),
  );
  await record(entity, values.id, "create", null, Object.fromEntries(columns.map((key) => [key, values[key] ?? null])));
}

async function update(table, entity, id, patch, context = {}) {
  const keys = Object.keys(patch);
  const [before] = (
    await client.query(`select ${keys.map((key) => `"${key}"`).join(", ")} from ${table} where id = $1 for update`, [id])
  ).rows;
  await client.query(
    `update ${table} set ${keys.map((key, i) => `"${key}" = $${i + 1}`).join(", ")} where id = $${keys.length + 1}`,
    [...keys.map((key) => patch[key]), id],
  );
  await record(entity, id, "update", { ...context, ...before }, { ...context, ...patch });
}

function report(plan) {
  const section = (title, lines) => {
    if (lines.length === 0) return;
    console.log(`\n## ${title} (${lines.length})`);
    for (const line of lines) console.log(`- ${line}`);
  };
  console.log(
    `Hárok: ${sheet.length} osôb. Spárované s DB: ${plan.matches.length}, nové: ${plan.personCreates.length}, ` +
      `doplnené osoby: ${plan.personUpdates.length}, nové partnerstvá: ${plan.partnershipCreates.length}, ` +
      `doplnené partnerstvá: ${plan.partnershipUpdates.length}.`,
  );
  section("Chyby – zápis sa nespustí", plan.errors);
  section("Spárované", plan.matches.map((item) => `${item.label} → ${item.db} (${item.how})`));
  section(
    "Doplní sa u existujúcich",
    [...plan.personUpdates, ...plan.partnershipUpdates].map(
      (item) => `${item.label}: ${Object.entries(item.patch).map(([key, value]) => `${key}=${key.endsWith("_id") ? "väzba" : show(key, value)}`).join(", ")}`,
    ),
  );
  section(
    "Rozpory – ostáva hodnota z DB",
    plan.conflicts.map((item) => `${item.person}: ${item.field} DB ${show(item.field, item.db)} × hárok ${show(item.field, item.sheet)}`),
  );
  section("Upozornenia", plan.warnings);
  section(
    "Nové partnerstvá",
    plan.partnershipCreates.map((item) => `${item.label} (${item.values.kind}${item.values.wedding_text ? `, ${item.values.wedding_text}` : ""})`),
  );
}

try {
  await client.query("begin");
  // Rovnaký zámok ako pridanie osoby v aplikácii, aby nové legacy_id nekolidovali.
  await client.query("select pg_advisory_xact_lock(20261104)");
  const people = (await client.query(`select id, ${PERSON_COLUMNS.join(", ")} from people`)).rows;
  const partnerships = (await client.query(`select id, ${PARTNERSHIP_COLUMNS.join(", ")} from partnerships`)).rows;

  const plan = planMerge({ sheet, db: { people, partnerships }, map, newId: randomUUID });
  report(plan);

  if (plan.errors.length > 0) {
    await client.query("rollback");
    process.exitCode = 1;
  } else if (!options.write) {
    await client.query("rollback");
    console.log("\nNanečisto, nič sa nezapísalo. Zápis: pridaj --write.");
  } else {
    for (const { values } of plan.personCreates) await insert("people", "person", PERSON_COLUMNS, values);
    for (const { id, patch } of plan.personUpdates) await update("people", "person", id, patch);
    for (const { values } of plan.partnershipCreates) await insert("partnerships", "partnership", PARTNERSHIP_COLUMNS, values);
    for (const { id, patch, context } of plan.partnershipUpdates) await update("partnerships", "partnership", id, patch, context);
    await client.query("commit");
    fs.mkdirSync(path.dirname(options.map), { recursive: true });
    fs.writeFileSync(options.map, `${JSON.stringify(plan.map, null, 2)}\n`);
    console.log(`\nZapísané. Mapa ID uložená do ${options.map}.`);
  }
} catch (error) {
  await client.query("rollback");
  throw error;
} finally {
  await client.end();
}

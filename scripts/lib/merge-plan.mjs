// Plán pripojenia ďalšieho hárku Osoby k existujúcemu stromu. Nič nezapisuje, len porovná hárok s DB.
// Pravidlá: databáza vyhráva, z hárku sa doplnia len prázdne polia a chýbajúce väzby, rozpory idú do reportu.
import { dateText } from "./osoby-sheet.mjs";

/** [pole v hárku, stĺpec v DB] */
export const PERSON_FIELDS = [
  ["title", "title"],
  ["givenName", "given_name"],
  ["surname", "surname"],
  ["birthSurname", "birth_surname"],
  ["gender", "gender"],
  ["birthText", "birth_text"],
  ["birthPlace", "birth_place"],
  ["residence", "residence"],
  ["occupation", "occupation"],
  ["phone", "phone"],
  ["email", "email"],
  ["deathText", "death_text"],
  ["deathPlace", "death_place"],
  ["burialPlace", "burial_place"],
  ["notes", "notes"],
];

const DATE_COLUMNS = new Set(["birth_text", "death_text", "wedding_text"]);
// Prípony pri mene („Novák ml.“) pri porovnávaní ignorujeme.
const NAME_SUFFIXES = new Set(["ml", "st"]);

const blank = (value) => value === null || value === undefined || String(value).trim() === "";

export function fold(text) {
  return String(text ?? "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[?.]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function surnameTokens(...names) {
  const tokens = new Set();
  for (const name of names) {
    for (const token of fold(name).split(/[\s-]+/)) {
      if (token && !NAME_SUFFIXES.has(token)) tokens.add(token);
    }
  }
  return tokens;
}

const overlaps = (a, b) => [...a].some((token) => b.has(token));

function same(column, a, b) {
  if (DATE_COLUMNS.has(column)) return dateText(String(a)) === dateText(String(b));
  return String(a).trim() === String(b).trim();
}

/** „zomrel“ bez dátumu nehovorí nič nové, keď DB už niečo má. */
const uninformative = (column, value) => column === "death_text" && /^zomrel/i.test(String(value).trim());

/** Partnerstvo bez sobáša: v hárku slovo „partner“ kdekoľvek v poznámke (podľa Návodu). */
const partnerNote = (notes) => /\bpartner/i.test(notes ?? "");

/**
 * @param {object} input
 * @param {ReturnType<import("./osoby-sheet.mjs").readSheetPeople>} input.sheet
 * @param {{ people: object[], partnerships: object[] }} input.db riadky z tabuliek people a partnerships
 * @param {Record<string, number>} [input.map] ID z hárku → legacy_id z predošlého importu
 * @param {() => string} input.newId generátor uuid pre nové záznamy
 */
export function planMerge({ sheet, db, map = {}, newId }) {
  const errors = [];
  const warnings = [];
  const conflicts = [];

  const bySheet = new Map();
  for (const original of sheet) {
    if (bySheet.has(original.sheetId)) errors.push(`ID ${original.sheetId} je v hárku dvakrát`);
    else bySheet.set(original.sheetId, { ...original });
  }
  const people = [...bySheet.values()].sort((a, b) => a.sheetId - b.sheetId);
  const who = (person) => `#${person.sheetId} ${person.givenName} ${person.surname}`.trim();

  for (const person of people) {
    for (const [key, label] of [
      ["fatherSheetId", "otca"],
      ["motherSheetId", "matky"],
      ["partnerSheetId", "partnera"],
    ]) {
      const target = person[key];
      if (target === null) continue;
      if (target === person.sheetId || !bySheet.has(target)) {
        warnings.push(`${who(person)}: ID ${label} ${target} v hárku nie je, väzba sa vynechá`);
        person[key] = null;
      }
    }
  }

  const partnersBySheet = new Map(people.map((person) => [person.sheetId, new Set()]));
  const childrenBySheet = new Map(people.map((person) => [person.sheetId, []]));
  for (const person of people) {
    if (person.partnerSheetId !== null) {
      partnersBySheet.get(person.sheetId).add(person.partnerSheetId);
      partnersBySheet.get(person.partnerSheetId).add(person.sheetId);
    }
    for (const parent of [person.fatherSheetId, person.motherSheetId]) {
      if (parent !== null) childrenBySheet.get(parent).push(person);
    }
  }

  const dbByLegacy = new Map(db.people.map((row) => [row.legacy_id, row]));
  const dbById = new Map(db.people.map((row) => [row.id, row]));
  const dbLabel = (row) => `${row.legacy_id} ${row.given_name} ${row.surname}`.trim();
  const dbPartners = new Map();
  for (const pair of db.partnerships) {
    for (const [a, b] of [
      [pair.person_a_id, pair.person_b_id],
      [pair.person_b_id, pair.person_a_id],
    ]) {
      if (!dbPartners.has(a)) dbPartners.set(a, new Set());
      dbPartners.get(a).add(b);
    }
  }
  const dbChildren = new Map();
  for (const row of db.people) {
    for (const parent of [row.father_id, row.mother_id]) {
      if (!parent) continue;
      if (!dbChildren.has(parent)) dbChildren.set(parent, []);
      dbChildren.get(parent).push(row);
    }
  }

  // --- Párovanie osôb z hárku s osobami v DB ---
  const match = new Map();
  const how = new Map();
  const taken = new Map();
  function claim(person, row, reason) {
    if (taken.has(row.id)) {
      errors.push(`${who(person)} aj ${who(bySheet.get(taken.get(row.id)))} sa párujú s tou istou osobou ${dbLabel(row)}`);
      return;
    }
    match.set(person.sheetId, row);
    taken.set(row.id, person.sheetId);
    how.set(person.sheetId, reason);
  }
  const sameName = (person, row) =>
    fold(person.givenName) !== "" &&
    fold(row.given_name) === fold(person.givenName) &&
    overlaps(surnameTokens(row.surname, row.birth_surname), surnameTokens(person.surname, person.birthSurname));

  for (const person of people) {
    const legacyId = map[person.sheetId];
    if (legacyId === undefined) continue;
    const row = dbByLegacy.get(legacyId);
    if (row) claim(person, row, "mapa");
    else errors.push(`${who(person)}: v mape má legacy_id ${legacyId}, ale tá osoba v DB nie je`);
  }

  for (const person of people) {
    if (match.has(person.sheetId) || blank(person.birthText)) continue;
    const candidates = db.people.filter(
      (row) => !blank(row.birth_text) && same("birth_text", row.birth_text, person.birthText) && sameName(person, row),
    );
    if (candidates.length === 1) claim(person, candidates[0], "meno a narodenie");
    else if (candidates.length > 1) {
      errors.push(`${who(person)}: v DB je viac osôb s rovnakým menom a narodením (${candidates.map(dbLabel).join(", ")})`);
    }
  }

  // Osoby bez zhody v narodení (napr. iný deň) spárujeme cez už spárovaného partnera, rodiča alebo dieťa.
  function relativeCandidates(person) {
    const pool = new Set();
    for (const partner of partnersBySheet.get(person.sheetId)) {
      const row = match.get(partner);
      if (row) for (const id of dbPartners.get(row.id) ?? []) pool.add(id);
    }
    for (const parent of [person.fatherSheetId, person.motherSheetId]) {
      const row = parent === null ? undefined : match.get(parent);
      if (row) for (const child of dbChildren.get(row.id) ?? []) pool.add(child.id);
    }
    for (const child of childrenBySheet.get(person.sheetId)) {
      const row = match.get(child.sheetId);
      if (row?.father_id) pool.add(row.father_id);
      if (row?.mother_id) pool.add(row.mother_id);
    }
    return [...pool].map((id) => dbById.get(id)).filter((row) => row && !taken.has(row.id) && sameName(person, row));
  }
  for (let progress = true; progress; ) {
    progress = false;
    for (const person of people) {
      if (match.has(person.sheetId)) continue;
      const candidates = relativeCandidates(person);
      if (candidates.length === 1) {
        claim(person, candidates[0], "cez príbuzného");
        progress = true;
      }
    }
  }
  for (const person of people) {
    if (match.has(person.sheetId)) continue;
    const candidates = relativeCandidates(person);
    if (candidates.length > 1) {
      errors.push(`${who(person)}: cez príbuzných sedí viac osôb v DB (${candidates.map(dbLabel).join(", ")})`);
      continue;
    }
    const lookalikes = db.people.filter((row) => sameName(person, row));
    if (lookalikes.length > 0) {
      warnings.push(`${who(person)} bude nová osoba, v DB je podobná: ${lookalikes.map(dbLabel).join(", ")}`);
    }
  }

  // --- Nové osoby ---
  let nextLegacy = Math.max(0, ...db.people.map((row) => row.legacy_id)) + 1;
  const created = new Map();
  for (const person of people) {
    if (!match.has(person.sheetId)) created.set(person.sheetId, { id: newId(), legacy_id: nextLegacy++ });
  }
  const uuidOf = (sheetId) => match.get(sheetId)?.id ?? created.get(sheetId).id;
  const labelOf = (id) => {
    const row = dbById.get(id);
    if (row) return dbLabel(row);
    const [sheetId, entry] = [...created].find(([, value]) => value.id === id);
    return `${entry.legacy_id} ${bySheet.get(sheetId).givenName} ${bySheet.get(sheetId).surname} (nová)`;
  };

  const personCreates = [];
  const visiting = new Set();
  function addCreate(person) {
    const entry = created.get(person.sheetId);
    if (personCreates.some((item) => item.sheetId === person.sheetId)) return;
    if (visiting.has(person.sheetId)) {
      errors.push(`${who(person)}: cyklus v rodičoch`);
      return;
    }
    visiting.add(person.sheetId);
    // Rodič, ktorý je tiež nový, sa musí vložiť skôr (cudzí kľúč).
    for (const parent of [person.fatherSheetId, person.motherSheetId]) {
      if (parent !== null && created.has(parent)) addCreate(bySheet.get(parent));
    }
    visiting.delete(person.sheetId);
    const values = { id: entry.id, legacy_id: entry.legacy_id };
    for (const [key, column] of PERSON_FIELDS) values[column] = blank(person[key]) ? null : person[key];
    values.given_name ??= "";
    values.surname ??= "";
    values.father_id = person.fatherSheetId === null ? null : uuidOf(person.fatherSheetId);
    values.mother_id = person.motherSheetId === null ? null : uuidOf(person.motherSheetId);
    personCreates.push({ sheetId: person.sheetId, values });
  }
  for (const person of people) if (created.has(person.sheetId)) addCreate(person);

  // --- Doplnenie existujúcich osôb ---
  const personUpdates = [];
  for (const person of people) {
    const row = match.get(person.sheetId);
    if (!row) continue;
    const patch = {};
    for (const [key, column] of PERSON_FIELDS) {
      const value = person[key];
      if (blank(value)) continue;
      if (blank(row[column])) patch[column] = value;
      else if (column !== "notes" && !same(column, row[column], value) && !uninformative(column, value)) {
        conflicts.push({ person: dbLabel(row), field: column, db: row[column], sheet: value });
      }
    }
    for (const [key, column] of [
      ["fatherSheetId", "father_id"],
      ["motherSheetId", "mother_id"],
    ]) {
      if (person[key] === null) continue;
      const target = uuidOf(person[key]);
      if (!row[column]) patch[column] = target;
      else if (row[column] !== target) {
        conflicts.push({ person: dbLabel(row), field: column, db: labelOf(row[column]), sheet: labelOf(target) });
      }
    }
    if (Object.keys(patch).length > 0) personUpdates.push({ id: row.id, label: dbLabel(row), patch });
  }

  // --- Partnerstvá ---
  const pairs = new Map();
  for (const person of people) {
    if (person.partnerSheetId === null) continue;
    const [low, high] = [person.sheetId, person.partnerSheetId].sort((a, b) => a - b);
    const key = `${low}:${high}`;
    if (!pairs.has(key)) pairs.set(key, { low, high, sides: [] });
    pairs.get(key).sides.push(person);
  }
  const pairCount = new Map();
  for (const { low, high } of pairs.values()) {
    pairCount.set(low, (pairCount.get(low) ?? 0) + 1);
    pairCount.set(high, (pairCount.get(high) ?? 0) + 1);
  }

  const partnershipCreates = [];
  const partnershipUpdates = [];
  for (const { low, high, sides } of pairs.values()) {
    const pairLabel = `${who(bySheet.get(low))} a ${who(bySheet.get(high))}`;
    const fields = [
      ["weddingText", "wedding_text"],
      ["weddingPlace", "wedding_place"],
    ];
    const disagree = fields.some(([key, column]) => {
      const filled = sides.filter((side) => !blank(side[key]));
      return filled.some((side) => !same(column, side[key], filled[0][key]));
    });
    // Sobáš v riadku osoby s viacerými manželstvami môže patriť inému manželstvu. Pri rozpore sa
    // dátum aj miesto berú spolu od strany, ktorá má len toto jedno partnerstvo.
    let sources = sides;
    if (disagree) {
      const single = sides.filter((side) => pairCount.get(side.sheetId) === 1);
      const chosen = single.length === 1 ? single[0] : sides[0];
      sources = [chosen];
      const describe = (side) => `${side.weddingText ?? "–"} ${side.weddingPlace ?? ""}`.trim();
      warnings.push(
        `${pairLabel}: sobáš sa v riadkoch líši (${sides.map((side) => `${describe(side)} u #${side.sheetId}`).join(", ")}), použité ${describe(chosen)} od #${chosen.sheetId}`,
      );
    }
    const wedding = {};
    for (const [key, column] of fields) {
      wedding[column] = sources.find((side) => !blank(side[key]))?.[key] ?? null;
    }
    const isPartner =
      blank(wedding.wedding_text) && (partnerNote(bySheet.get(low).notes) || partnerNote(bySheet.get(high).notes));
    const kind = isPartner ? "partner" : "marriage";

    const a = uuidOf(low);
    const b = uuidOf(high);
    const existing = db.partnerships.find(
      (pair) => (pair.person_a_id === a && pair.person_b_id === b) || (pair.person_a_id === b && pair.person_b_id === a),
    );
    if (!existing) {
      partnershipCreates.push({ label: pairLabel, values: { id: newId(), person_a_id: a, person_b_id: b, kind, ...wedding } });
      continue;
    }
    const patch = {};
    for (const column of ["wedding_text", "wedding_place"]) {
      if (blank(wedding[column])) continue;
      if (blank(existing[column])) patch[column] = wedding[column];
      else if (!same(column, existing[column], wedding[column])) {
        conflicts.push({ person: pairLabel, field: column, db: existing[column], sheet: wedding[column] });
      }
    }
    if (existing.kind !== kind && !(kind === "marriage" && blank(wedding.wedding_text))) {
      conflicts.push({ person: pairLabel, field: "kind", db: existing.kind, sheet: kind });
    }
    if (Object.keys(patch).length > 0) {
      partnershipUpdates.push({ id: existing.id, label: pairLabel, patch, context: { person_a_id: existing.person_a_id, person_b_id: existing.person_b_id } });
    }
  }

  for (const person of people) {
    if ((person.weddingText || person.weddingPlace) && partnersBySheet.get(person.sheetId).size === 0) {
      warnings.push(`${who(person)}: sobáš ${person.weddingText ?? ""} ${person.weddingPlace ?? ""} bez partnera sa neuloží`.replace(/\s+/g, " "));
    }
  }

  const matches = people
    .filter((person) => match.has(person.sheetId))
    .map((person) => ({ sheetId: person.sheetId, label: who(person), db: dbLabel(match.get(person.sheetId)), how: how.get(person.sheetId) }));
  const resultMap = Object.fromEntries(
    people.map((person) => [person.sheetId, match.get(person.sheetId)?.legacy_id ?? created.get(person.sheetId).legacy_id]),
  );

  return { matches, personCreates, personUpdates, partnershipCreates, partnershipUpdates, conflicts, warnings, errors, map: resultMap };
}

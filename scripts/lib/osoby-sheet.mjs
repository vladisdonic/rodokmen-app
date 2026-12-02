// Čítanie exportu hárku Osoby (CSV z Google Sheets alebo Excelu), spoločné pre importy.
import fs from "node:fs";

/** Premenné z .env.local, ak ich nedalo prostredie (napr. `npx neon-env run -- node …`). */
export function loadEnv(path) {
  if (!fs.existsSync(path)) return;
  const text = fs.readFileSync(path, "utf8");
  for (const line of text.split("\n")) {
    if (!line || line.startsWith("#")) continue;
    const i = line.indexOf("=");
    if (i === -1) continue;
    const key = line.slice(0, i);
    let value = line.slice(i + 1);
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (inQuotes) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"') {
      inQuotes = true;
    } else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (char !== "\r") {
      field += char;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((cells) => cells.some((cell) => cell.trim() !== ""));
}

export function emptyToNull(value) {
  const trimmed = value?.trim() ?? "";
  return trimmed === "" ? null : trimmed;
}

export function intOrNull(value) {
  const trimmed = value?.trim() ?? "";
  if (!/^\d+$/.test(trimmed)) return null;
  return Number(trimmed);
}

// Rovnaké pravidlá ako src/lib/dates.ts a db/migrations/001_normalize_dates.sql:
// sériové čísla z Excelu (základ 1899-12-30) a „09.08.1975“ zapíše ako „9. 8. 1975“.
export function dateText(value) {
  const trimmed = emptyToNull(value);
  if (trimmed === null) return null;
  if (/^\d{5}$/.test(trimmed) || (/^\d{4}$/.test(trimmed) && Number(trimmed) > 2100)) {
    const date = new Date(Date.UTC(1899, 11, 30) + Number(trimmed) * 86_400_000);
    return `${date.getUTCDate()}. ${date.getUTCMonth() + 1}. ${date.getUTCFullYear()}`;
  }
  const full = trimmed.match(/^(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})$/);
  if (full) return `${Number(full[1])}. ${Number(full[2])}. ${full[3]}`;
  return trimmed;
}

/**
 * Osoby z hárku. `sheetId` je číslo zo stĺpca ID (v rámci jedného hárku), väzby sú tiež ID z hárku.
 * Riadky len s predvyplneným ID (bez mena aj priezviska) sa preskočia.
 */
export function readSheetPeople(csvText) {
  const parsed = parseCsv(csvText);
  const headerIndex = parsed.findIndex((row) => row[0]?.trim() === "ID");
  if (headerIndex === -1) throw new Error("V CSV chýba hlavička ID");
  const index = Object.fromEntries(parsed[headerIndex].map((name, i) => [name.trim(), i]));
  const cell = (record, name) => record[index[name]] ?? "";

  const people = [];
  for (const record of parsed.slice(headerIndex + 1)) {
    const sheetId = intOrNull(cell(record, "ID"));
    if (sheetId === null) continue;
    const givenName = emptyToNull(cell(record, "Meno"));
    const surname = emptyToNull(cell(record, "Priezvisko"));
    if (givenName === null && surname === null) continue;
    const gender = emptyToNull(cell(record, "Pohlavie (M/Ž)"));
    people.push({
      sheetId,
      title: emptyToNull(cell(record, "Titul")),
      givenName: givenName ?? "",
      surname: surname ?? "",
      birthSurname: emptyToNull(cell(record, "Rodné priezvisko")),
      gender: gender === "M" || gender === "Ž" ? gender : null,
      birthText: dateText(cell(record, "Narodený")),
      birthPlace: emptyToNull(cell(record, "Miesto narodenia")),
      residence: emptyToNull(cell(record, "Žijú / Žili na mieste")),
      occupation: emptyToNull(cell(record, "Povolanie")),
      phone: emptyToNull(cell(record, "Mobil")),
      email: emptyToNull(cell(record, "e-mail")),
      deathText: dateText(cell(record, "Úmrtie")),
      deathPlace: emptyToNull(cell(record, "Miesto úmrtia")),
      burialPlace: emptyToNull(cell(record, "Pochovaný")),
      notes: emptyToNull(cell(record, "Poznámka / zdroj")),
      fatherSheetId: intOrNull(cell(record, "ID otca")),
      motherSheetId: intOrNull(cell(record, "ID matky")),
      partnerSheetId: intOrNull(cell(record, "ID partnera")),
      weddingText: dateText(cell(record, "Sobáš")),
      weddingPlace: emptyToNull(cell(record, "Sobáš v meste")),
    });
  }
  return people;
}

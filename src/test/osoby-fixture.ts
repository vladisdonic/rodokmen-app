import fs from "node:fs";
import type { FamilyGraph, Gender, Partnership } from "@/lib/family";

/**
 * data/osoby.csv je export hárku Osoby (s kontaktmi, preto nie je v gite).
 * Stĺpec „Vzťah k: Ing. Marián Novák“ je sada očakávaných výsledkov pre osobu 1.
 */
export const CSV_PATH = new URL("../../data/osoby.csv", import.meta.url);
const RELATION_COLUMN = "Vzťah k: Ing. Marián Novák";

function parseCsv(text: string) {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"') quoted = true;
    else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (char !== "\r") field += char;
  }
  if (field || row.length) rows.push([...row, field]);
  return rows;
}

export function loadFixture() {
  const rows = parseCsv(fs.readFileSync(CSV_PATH, "utf8"));
  const headerIndex = rows.findIndex((row) => row[0]?.trim() === "ID");
  const header = rows[headerIndex].map((name) => name.trim());
  const column = (row: string[], name: string) => (row[header.indexOf(name)] ?? "").trim();
  const int = (value: string) => (/^\d+$/.test(value) ? Number(value) : null);

  const records = rows.slice(headerIndex + 1).filter((row) => int(row[0]?.trim() ?? "") !== null);
  const expected = new Map<number, string>();
  const graph: FamilyGraph = { people: [], partnerships: [] };
  const pairs = new Map<string, Partnership>();
  const notes = new Map<number, string>();

  for (const row of records) {
    const id = int(column(row, "ID"))!;
    const gender = column(row, "Pohlavie (M/Ž)");
    const relation = column(row, RELATION_COLUMN);
    if (relation) expected.set(id, relation);
    notes.set(id, column(row, "Poznámka / zdroj"));
    graph.people.push({
      id,
      title: null,
      givenName: column(row, "Meno"),
      surname: column(row, "Priezvisko"),
      birthSurname: null,
      gender: gender === "M" || gender === "Ž" ? (gender as Gender) : null,
      birthText: column(row, "Narodený") || null,
      birthPlace: null,
      deathText: null,
      deathPlace: null,
      occupation: null,
      fatherId: int(column(row, "ID otca")),
      motherId: int(column(row, "ID matky")),
      photoCount: 0,
      documentCount: 0,
      portraitId: null,
    });
  }
  for (const row of records) {
    const id = int(column(row, "ID"))!;
    const partnerId = int(column(row, "ID partnera"));
    if (partnerId === null) continue;
    const [a, b] = id < partnerId ? [id, partnerId] : [partnerId, id];
    // Rovnaké pravidlo ako migrácia 002: poznámka „Partner/Partnerka …“ = bez sobáša.
    const isPartner = [a, b].some((personId) => /^partner(ka)?\b/i.test(notes.get(personId) ?? ""));
    pairs.set(`${a}:${b}`, { id: `${a}:${b}`, a, b, kind: isPartner ? "partner" : "marriage", weddingText: null, weddingPlace: null });
  }
  graph.partnerships = [...pairs.values()];
  return { graph, expected };
}


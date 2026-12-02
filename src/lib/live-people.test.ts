import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Čítania osôb idú cez pohľad `live_people` (bez zmazaných). Priamo do `people` smú len zápisy
 * a miesta, ktoré zmazané osoby potrebujú vidieť – tie sú vymenované tu, každé s dôvodom.
 * Nový dotaz `from people` / `join people` mimo zoznamu tento test zastaví.
 */
const ALLOWED: Record<string, string> = {
  // nové legacy_id musí byť väčšie aj od zmazaných (inak by obnovená osoba kolidovala)
  "src/app/actions/edits.ts: select coalesce(max(legacy_id), 0) + 1 as next from people": "legacy_id",
  // zámok osoby pri ukladaní príbehu
  "src/app/actions/edits.ts: select 1 from people where id = $1 for update": "lock",
  // história pomenúva aj zmazané osoby a autorov
  "src/lib/data.ts: join people p on p.id::text in (": "history",
  "src/lib/data.ts: join people p on p.id = mp.person_id": "history",
  "src/lib/data.ts: left join people a on a.id = c.author_person_id": "history",
  "src/lib/data.ts: select id, legacy_id from people": "history",
  "src/lib/data.ts: from people where deleted_at is not null": "history",
  // vrátenie vytvorenia osoby počíta všetky deti (aj skryté), aby kaskáda nič nezmazala
  "src/lib/changes.ts: (select count(*) from people where father_id = $1 or mother_id = $1)": "revert",
};

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

describe("live_people", () => {
  it("čítania osôb nejdú priamo do tabuľky people (okrem vymenovaných výnimiek)", () => {
    const root = join(__dirname, "..", "..");
    const direct = sourceFiles(join(root, "src")).flatMap((file) =>
      readFileSync(file, "utf8")
        .split("\n")
        .filter((line) => /\b(from|join)\s+people\b/.test(line))
        .map((line) => `${relative(root, file)}: ${line.trim()}`),
    );
    const allowed = (entry: string) =>
      Object.keys(ALLOWED).some((key) => {
        const [file, snippet] = [key.slice(0, key.indexOf(": ")), key.slice(key.indexOf(": ") + 2)];
        return entry.startsWith(`${file}: `) && entry.includes(snippet);
      });
    const unexpected = direct.filter((entry) => !allowed(entry));
    expect(unexpected).toEqual([]);
  });
});

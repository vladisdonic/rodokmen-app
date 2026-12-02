import type { Metadata } from "next";
import Link from "next/link";
import { getChanges, getFamilyGraph, getHiddenPeopleNames, getMediaTitles, getPageTitles, getPersonUuidMap, type ChangeEntry } from "@/lib/data";
import { formatTimestamp } from "@/lib/dates";
import { indexFamily, type FamilyIndex } from "@/lib/family";
import { DOC_TYPES } from "@/lib/media";
import { displayName } from "@/lib/people";
import { getGuestLabels } from "@/lib/photo-tags-data";
import { boxChange, guestLabelsFromChanges } from "@/lib/tag-history";
import { RevertButton } from "./revert-button";

export const metadata: Metadata = { title: "História zmien" };

const FIELD_LABELS: Record<string, string> = {
  title: "titul",
  given_name: "meno",
  surname: "priezvisko",
  birth_surname: "rodné priezvisko",
  gender: "pohlavie",
  birth_text: "narodenie",
  birth_place: "miesto narodenia",
  residence: "bydlisko",
  occupation: "povolanie",
  phone: "mobil",
  email: "e-mail",
  death_text: "úmrtie",
  death_place: "miesto úmrtia",
  burial_place: "pochovaný/á",
  notes: "poznámka",
  father_id: "otec",
  mother_id: "matka",
  portrait_media_id: "ilustračný obrázok",
  kind: "druh",
  wedding_text: "sobáš",
  wedding_place: "miesto sobáša",
  folder: "album",
  year: "rok",
  place: "miesto",
  source: "zdroj",
  doc_type: "typ dokumentu",
  transcript: "prepis",
  label: "kto to je",
  deleted_reason: "dôvod zmazania",
};

const PAGE_LABELS: Record<string, string> = { title: "nadpis", body: "text" };

const HIDDEN = new Set(["deleted_at", "person_a_id", "person_b_id", "media_id", "person_id", "legacy_id", "storage_key", "content_type", "created_by"]);

/** Súradnice rámčeka na fotke sa nevypisujú – história ukáže len jeden riadok „poloha na fotke“. */
const BOX_KEYS = new Set(["x", "y", "w", "h"]);
const BOX_CHANGE = { added: "doplnená", removed: "zrušená", moved: "upravená" } as const;

type Names = {
  index: FamilyIndex;
  uuids: Map<string, number>;
  media: Map<string, { title: string; kind: string }>;
  pages: Map<string, string>;
  /** Poznámky ľudí mimo rodokmeňa – úprava polohy ich v zázname nemá. */
  guests: Map<string, string>;
  /** Zmazané (skryté) osoby: legacy_id → meno. */
  hidden: Map<number, string>;
};

function personName(names: Names, uuid: unknown) {
  const legacy = typeof uuid === "string" ? names.uuids.get(uuid) : undefined;
  const person = legacy !== undefined ? names.index.byId.get(legacy) : undefined;
  if (person) return displayName(person);
  const hidden = legacy !== undefined ? names.hidden.get(legacy) : undefined;
  return hidden ? `${hidden} (zmazaná osoba)` : "odstránená osoba";
}

function formatValue(names: Names, key: string, value: unknown) {
  if (value === null || value === undefined || value === "") return "—";
  if (key === "father_id" || key === "mother_id") return personName(names, value);
  if (key === "portrait_media_id") return `„${names.media.get(String(value))?.title ?? "odstránená fotka"}“`;
  if (key === "kind") return value === "partner" ? "partnerstvo" : value === "marriage" ? "manželstvo" : String(value);
  if (key === "doc_type") return DOC_TYPES.find((type) => type.id === value)?.label ?? String(value);
  if (key === "gender") return value === "M" ? "muž" : value === "Ž" ? "žena" : String(value);
  const text = String(value);
  return text.length > 120 ? `${text.slice(0, 119)}…` : text;
}

/** Jedna veta o zmene: „pridal(a) osobu…“, „upravil(a) sobáš…“. */
function describe(change: ChangeEntry, names: Names, female: boolean) {
  const verb = (masculine: string) => (female ? masculine.replace(/l$/, "la") : masculine);
  const row = change.after ?? change.before ?? {};
  const subject = (() => {
    switch (change.entity) {
      case "person":
        return personName(names, change.entityId);
      case "partnership":
        return `${personName(names, row.person_a_id)} a ${personName(names, row.person_b_id)}`;
      case "media_people":
        return `${personName(names, row.person_id)} na „${names.media.get(String(row.media_id))?.title ?? "súbore"}“`;
      case "media_guest": {
        const label = row.label ?? change.before?.label ?? names.guests.get(change.entityId);
        // „človeka“ sedí v akuzatíve (označil) aj genitíve (upravil označenie).
        return `${label ? `„${String(label)}“ (mimo rodokmeňa)` : "človeka mimo rodokmeňa"} na „${names.media.get(String(row.media_id))?.title ?? "súbore"}“`;
      }
      case "media":
        return `„${String(row.title ?? names.media.get(change.entityId)?.title ?? "súbor")}“`;
      case "page":
        if (row.person_id) return personName(names, row.person_id);
        return `„${names.pages.get(change.entityId) ?? String(row.title ?? change.entityId)}“`;
    }
  })();
  const noun = {
    person: "osobu",
    partnership: "vzťah",
    media_people: "označenie",
    media_guest: "označenie",
    media: row.kind === "document" ? "dokument" : row.kind === "video" ? "video" : "fotku",
    page: row.person_id ? "príbeh" : "stránku",
  }[change.entity];

  if (change.entity === "media_people" || change.entity === "media_guest") {
    if (change.action === "update") return `${verb("upravil")} označenie ${subject}`;
    const portrait = change.action === "delete" && row.portrait === true ? " (bola to ilustračná fotka)" : "";
    return `${change.action === "delete" ? verb("odobral") : verb("označil")} ${subject}${portrait}`;
  }
  // Zmazanie osoby je skrytie (deleted_at), v histórii je to úprava – opíšeme ju ľudsky.
  if (change.entity === "person" && change.action === "update" && change.after && "deleted_at" in change.after) {
    const name = subject.replace(" (zmazaná osoba)", "");
    return change.after.deleted_at ? `${verb("zmazal")} osobu ${name}` : `${verb("obnovil")} osobu ${name}`;
  }
  if (change.action === "create") return `${change.entity === "media" ? verb("nahral") : verb("pridal")} ${noun} ${subject}`;
  if (change.action === "delete") return `${verb("odstránil")} ${noun} ${subject}`;
  return `${verb("upravil")} ${change.entity === "person" ? "" : `${noun} `}${subject}`;
}

export default async function HistoryPage({ searchParams }: PageProps<"/historia">) {
  const params = await searchParams;
  const personId = typeof params.osoba === "string" && Number.isInteger(Number(params.osoba)) ? Number(params.osoba) : undefined;
  const deletedId = Number(params.zmazane);
  const [graph, changes, uuids, media, pages, currentGuests, hidden] = await Promise.all([
    getFamilyGraph(),
    getChanges({ personId }),
    getPersonUuidMap(),
    getMediaTitles(),
    getPageTitles(),
    getGuestLabels(),
    getHiddenPeopleNames(),
  ]);
  const index = indexFamily(graph);
  // Odobraní ľudia mimo rodokmeňa už v DB nie sú – ich poznámka je v histórii.
  const guests = new Map([...guestLabelsFromChanges(changes), ...currentGuests]);
  const names: Names = { index, uuids, media, pages, guests, hidden };
  const deletedName = hidden.get(deletedId);
  const person = personId !== undefined ? index.byId.get(personId) : undefined;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-6 md:px-6 md:py-10">
      <div className="flex flex-col gap-2">
        <p className="text-xs tracking-[0.08em] text-ink-3 uppercase">Kto čo doplnil</p>
        <h1 className="font-serif text-[44px] leading-none md:text-[56px]">História zmien</h1>
        {person && (
          <p className="text-sm text-ink-2">
            Len zmeny okolo osoby{" "}
            <Link href={`/osoba/${person.id}`} className="underline underline-offset-[3px]">
              {displayName(person)}
            </Link>{" "}
            ·{" "}
            <Link href="/historia" className="text-ink-3 underline underline-offset-[3px]">
              zobraziť všetky
            </Link>
          </p>
        )}
      </div>

      {deletedName && (
        <p role="status" className="rounded-card border border-edge-2 bg-panel-deep px-4 py-3 text-sm">
          Osoba {deletedName} je zmazaná. Ak to bola chyba, kliknite pri zázname „zmazal/a osobu {deletedName}“ na <span className="font-medium">Vrátiť</span> –
          osoba sa obnoví aj so všetkými väzbami.
        </p>
      )}

      {changes.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-edge-3 px-6 py-12 text-center text-sm text-ink-3">
          Zatiaľ tu nie sú žiadne zmeny. Keď niekto doplní údaje alebo nahrá fotku, objaví sa to tu.
        </p>
      ) : (
        <ol className="flex flex-col">
          {changes.map((change) => {
            const author = change.authorId !== null ? index.byId.get(change.authorId) : undefined;
            const fields =
              change.action === "update"
                ? Object.keys(change.after ?? {}).filter((key) => !HIDDEN.has(key) && !BOX_KEYS.has(key))
                : [];
            const boxKind = change.action === "update" ? boxChange(change.before, change.after) : null;
            const box = boxKind && BOX_CHANGE[boxKind];
            return (
              <li key={change.id} className="flex flex-col gap-2 border-t border-edge py-4 first:border-t-0">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <p className="text-[15px] leading-snug">
                    <span className="font-medium">{author ? displayName(author) : ((change.authorId !== null && hidden.get(change.authorId)) || "Niekto")}</span>{" "}
                    {describe(change, names, author?.gender === "Ž")}
                  </p>
                  {change.revertedAt ? (
                    <span className="rounded-full border border-edge-2 px-2.5 py-0.5 text-xs text-ink-3">vrátené</span>
                  ) : (
                    <RevertButton changeId={change.id} />
                  )}
                </div>
                {(fields.length > 0 || box) && (
                  <dl className="grid grid-cols-[120px_minmax(0,1fr)] gap-x-3 gap-y-1 text-[13px]">
                    {box && (
                      <div className="contents">
                        <dt className="text-ink-3">poloha na fotke</dt>
                        <dd>{box}</dd>
                      </div>
                    )}
                    {fields.map((key) => (
                      <div key={key} className="contents">
                        <dt className="text-ink-3">{change.entity === "page" ? PAGE_LABELS[key] : (FIELD_LABELS[key] ?? key)}</dt>
                        {change.entity === "page" && key === "body" ? (
                          <dd>upravený</dd>
                        ) : (
                          <dd>
                            <span className="text-ink-3 line-through">{formatValue(names, key, change.before?.[key])}</span>
                            <span className="px-1.5 text-accent">→</span>
                            {formatValue(names, key, change.after?.[key])}
                          </dd>
                        )}
                      </div>
                    ))}
                  </dl>
                )}
                <p className="text-xs text-ink-3">
                  {formatTimestamp(change.at, true)}
                  {change.revertsId !== null && " · vrátenie predchádzajúcej zmeny"}
                  {change.people.length > 0 &&
                    change.entity !== "person" &&
                    change.people.filter((id) => index.byId.has(id)).slice(0, 3).map((id) => (
                      <span key={id}>
                        {" · "}
                        <Link href={`/osoba/${id}`} className="underline underline-offset-2">
                          {displayName(index.byId.get(id)!)}
                        </Link>
                      </span>
                    ))}
                </p>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}

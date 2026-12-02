"use client";

import { useActionState, useMemo, useState } from "react";
import Link from "next/link";
import { FileText, Upload, X } from "lucide-react";
import { updateMedia, type ActionResult } from "@/app/actions/edits";
import { useScrollLock } from "@/components/overlay-hooks";
import { UploadDialog } from "@/components/upload-dialog";
import type { ArchiveHint } from "@/lib/archive-hints";
import { indexFamily, type FamilyGraph } from "@/lib/family";
import { DOC_TYPES, docTypeLabel, isImage, mediaUrl, type DocType, type MediaItem } from "@/lib/media";
import { displayName } from "@/lib/people";
import type { SearchItem } from "@/lib/search";

type Props = {
  graph: FamilyGraph;
  documents: MediaItem[];
  hints: ArchiveHint[];
  people: SearchItem[];
  initialDocument: string | null;
  upload: { people: number[] } | null;
};

type UploadDefaults = { people: number[]; docType?: DocType; title?: string };

const HINTS_SHOWN = 8;
const select = "h-10 w-full rounded-full md:w-auto border border-edge-2 bg-transparent px-3 text-[13px] text-ink-2 outline-none focus:border-edge-3";

export function Documents({ graph, documents, hints, people, initialDocument, upload }: Props) {
  const index = useMemo(() => indexFamily(graph), [graph]);
  const [type, setType] = useState<DocType | null>(null);
  const [personId, setPersonId] = useState<number | null>(null);
  const [decade, setDecade] = useState<number | null>(null);
  // null = nič nevybraté (ukáže sa prvý dokument, aj čerstvo nahraný), "" = náhľad zatvorený.
  const [openId, setOpenId] = useState<string | null>(initialDocument);
  const [uploading, setUploading] = useState<UploadDefaults | null>(upload);
  const [allHints, setAllHints] = useState(false);

  const decades = [...new Set(documents.map((item) => (item.year ? Math.floor(item.year / 10) * 10 : null)))]
    .filter((value): value is number => value !== null)
    .sort((left, right) => left - right);
  const documentPeople = [...new Set(documents.flatMap((item) => item.people))]
    .map((id) => index.byId.get(id))
    .filter((person) => person !== undefined)
    .sort((left, right) => displayName(left).localeCompare(displayName(right), "sk"));

  const visible = documents.filter(
    (item) =>
      (type === null || item.docType === type) &&
      (personId === null || item.people.includes(personId)) &&
      (decade === null || (item.year !== null && Math.floor(item.year / 10) * 10 === decade)),
  );
  const open = openId === null ? visible[0] : documents.find((item) => item.id === openId);
  const names = (item: MediaItem) =>
    item.people.map((id) => index.byId.get(id)).filter((person) => person !== undefined).map(displayName).join(", ");

  return (
    <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-6 px-4 py-6 md:px-6 md:py-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <p className="text-xs tracking-[0.08em] text-ink-3 uppercase">Matriky, listy a úradné záznamy</p>
          <h1 className="font-serif text-[44px] leading-none md:text-[56px]">Dokumenty</h1>
        </div>
        <button
          type="button"
          onClick={() => setUploading({ people: [] })}
          className="flex min-h-11 items-center gap-2 rounded-control bg-accent px-4 text-sm font-semibold text-night hover:bg-[#f0bd5e]"
        >
          <Upload size={16} strokeWidth={1.8} aria-hidden="true" />
          Nahrať dokument
        </button>
      </div>

      {/* Na mobile typy v posúvanom páse a výbery pod ním, aby neboli schované za okrajom. */}
      <div className="flex flex-col gap-3 md:flex-row md:flex-wrap md:items-center md:gap-2">
        <div className="no-scrollbar -mx-4 flex items-center gap-2 overflow-x-auto px-4 md:contents">
        {[{ id: null, plural: "Všetky" }, ...DOC_TYPES].map((item) => (
          <button
            key={item.plural}
            type="button"
            aria-pressed={type === item.id}
            onClick={() => setType(item.id)}
            className={`min-h-10 flex-none rounded-full px-3.5 text-[13px] ${
              type === item.id ? "bg-ink font-medium text-night" : "border border-edge-2 text-ink-2 hover:text-ink"
            }`}
          >
            {item.plural}
          </button>
        ))}
        </div>
        <span className="mx-1 hidden h-6 w-px bg-edge-2 md:block" />
        <div className="flex gap-2 md:contents">
        <label className="min-w-0 flex-1 md:flex-none">
          <span className="sr-only">Osoba</span>
          <select className={select} value={personId ?? ""} onChange={(event) => setPersonId(event.target.value ? Number(event.target.value) : null)}>
            <option value="">Osoba: všetky</option>
            {documentPeople.map((person) => (
              <option key={person.id} value={person.id}>
                {displayName(person)}
              </option>
            ))}
          </select>
        </label>
        <label className="min-w-0 flex-1 md:flex-none">
          <span className="sr-only">Obdobie</span>
          <select className={select} value={decade ?? ""} onChange={(event) => setDecade(event.target.value ? Number(event.target.value) : null)}>
            <option value="">Obdobie: všetky</option>
            {decades.map((value) => (
              <option key={value} value={value}>
                {value}–{value + 9}
              </option>
            ))}
          </select>
        </label>
        </div>
      </div>

      <div className={`grid gap-6 ${open ? "lg:grid-cols-[minmax(0,1fr)_400px]" : ""}`}>
        <div className="flex min-w-0 flex-col gap-8">
          {visible.length === 0 ? (
            <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-edge-3 px-6 py-14 text-center">
              <FileText size={32} strokeWidth={1.3} className="text-ink-3" aria-hidden="true" />
              <p className="font-serif text-2xl">{documents.length === 0 ? "Zatiaľ žiadne dokumenty" : "Nič také tu nie je"}</p>
              <p className="max-w-md text-sm text-ink-3">
                Krstné, sobášne a úmrtné záznamy, listy či pamiatky. Nižšie sú návrhy, čo by sa oplatilo nájsť.
              </p>
            </div>
          ) : (
            <div className="overflow-hidden rounded-2xl border border-edge">
              <table className="w-full border-collapse text-left text-sm">
                <thead className="hidden bg-panel-deep text-xs text-ink-3 md:table-header-group">
                  <tr>
                    <th className="px-4 py-3 font-normal">Dokument</th>
                    <th className="px-4 py-3 font-normal">Osoby</th>
                    <th className="px-4 py-3 font-normal">Rok</th>
                    <th className="px-4 py-3 font-normal">Miesto</th>
                    <th className="px-4 py-3 font-normal">
                      <span className="sr-only">Akcie</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((item) => {
                    // Na mobile jeden riadok s vyplnenými údajmi namiesto stĺpcov s pomlčkami.
                    const meta = [names(item), item.year, item.place].filter(Boolean).join(" · ");
                    // Automaticky vybraný prvý dokument je vidno len na desktope, na mobile ho nezvýrazňovať.
                    const highlight = item.id === open?.id ? (openId === null ? "lg:bg-raised" : "bg-raised") : "";
                    return (
                    <tr
                      key={item.id}
                      className={`flex flex-col gap-2 border-t border-edge py-3 first:border-t-0 md:table-row md:py-0 md:first:border-t ${highlight}`}
                    >
                      <td className="px-4 md:py-3">
                        <span className="flex items-start gap-3 md:items-center">
                          <FileText size={20} strokeWidth={1.4} className="mt-0.5 flex-none text-ink-3 md:mt-0" aria-hidden="true" />
                          <span className="flex min-w-0 flex-col">
                            <span className="text-[15px] md:truncate">{item.title}</span>
                            <span className="text-xs text-ink-3">{docTypeLabel(item.docType)}{item.fromDrive ? " · z Drive" : ""}</span>
                            {meta && <span className="mt-1 text-[13px] text-ink-2 md:hidden">{meta}</span>}
                          </span>
                        </span>
                      </td>
                      <td className="hidden px-4 text-ink-2 md:table-cell md:py-3">{names(item) || "—"}</td>
                      <td className="hidden px-4 md:table-cell md:py-3">{item.year ?? "—"}</td>
                      <td className="hidden px-4 md:table-cell md:py-3">{item.place ?? "—"}</td>
                      <td className="pr-4 pl-12 md:px-4 md:py-3 md:text-right">
                        <button
                          type="button"
                          onClick={() => setOpenId(item.id)}
                          className="min-h-9 rounded-control border border-edge-2 px-3 text-[13px] hover:border-edge-3"
                        >
                          Náhľad
                        </button>
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <section aria-labelledby="hladat" className="flex flex-col gap-4">
            <div className="flex flex-col gap-1">
              <h2 id="hladat" className="font-serif text-[34px] leading-none">
                Čo ešte hľadať v archívoch
              </h2>
              <p className="text-sm text-ink-3">Návrhy vychádzajú z chýbajúcich údajov v rodokmeni.</p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {(allHints ? hints : hints.slice(0, HINTS_SHOWN)).map((hint) => (
                <div key={hint.key} className="flex flex-col gap-2 rounded-card border border-edge-2 bg-panel-deep p-4">
                  <span className="font-serif text-lg leading-tight">{hint.title}</span>
                  <span className="text-[13px] text-ink-3">{hint.why}</span>
                  <div className="mt-1 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setUploading({ people: hint.personIds, docType: hint.docType, title: hint.title.replace(/^[^:]+: /, "") })}
                      className="min-h-9 rounded-control border border-edge-2 px-3 text-[13px] hover:border-edge-3"
                    >
                      Priložiť nález
                    </button>
                    <Link href={`/osoba/${hint.personIds[0]}/upravit`} className="flex min-h-9 items-center px-2 text-[13px] text-ink-2 hover:text-ink">
                      Doplniť údaj
                    </Link>
                  </div>
                </div>
              ))}
            </div>
            {!allHints && hints.length > HINTS_SHOWN && (
              <button type="button" onClick={() => setAllHints(true)} className="min-h-11 self-start text-sm text-ink-2 underline underline-offset-[3px]">
                Zobraziť všetky ({hints.length})
              </button>
            )}
          </section>
        </div>

        {open && <Preview key={open.id} item={open} names={names(open)} desktopOnly={openId === null} onClose={() => setOpenId("")} />}
      </div>

      {uploading && (
        <UploadDialog
          kind="document"
          people={people}
          defaultPeople={uploading.people}
          defaultDocType={uploading.docType}
          defaultTitle={uploading.title}
          onClose={() => setUploading(null)}
        />
      )}
    </div>
  );
}

/** `desktopOnly`: automaticky vybraný dokument na mobile neprekryje celú obrazovku. */
function Preview({ item, names, desktopOnly, onClose }: { item: MediaItem; names: string; desktopOnly: boolean; onClose: () => void }) {
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(updateMedia.bind(null, item.id), null);
  useScrollLock(!desktopOnly, "(max-width: 1023px)");

  return (
    <aside
      aria-label="Náhľad dokumentu"
      className={`safe-pad fixed inset-0 z-40 ${desktopOnly ? "hidden lg:flex" : "flex"} flex-col gap-4 overflow-y-auto overscroll-contain bg-night lg:sticky lg:top-6 lg:z-0 lg:max-h-[calc(100dvh-48px)] lg:self-start lg:rounded-panel lg:border lg:border-edge-2 lg:bg-panel`}
    >
      <div className="relative flex min-h-[300px] items-center justify-center overflow-hidden rounded-card bg-raised">
        {isImage(item) ? (
          // eslint-disable-next-line @next/next/no-img-element -- súkromné skeny cez /api/media
          <img src={mediaUrl(item.id)} alt={item.title} className="max-h-[60dvh] w-full object-contain" />
        ) : item.contentType === "application/pdf" ? (
          <iframe src={mediaUrl(item.id)} title={item.title} className="h-[60dvh] w-full bg-ink" />
        ) : (
          <FileText size={48} strokeWidth={1.2} className="text-ink-3" aria-hidden="true" />
        )}
        <button
          type="button"
          aria-label="Zavrieť náhľad"
          onClick={onClose}
          className="absolute top-2 right-2 flex size-11 items-center justify-center rounded-full bg-night/70"
        >
          <X size={18} strokeWidth={1.6} aria-hidden="true" />
        </button>
      </div>
      <div className="flex flex-col gap-1">
        <p className="text-xs text-ink-3">{[docTypeLabel(item.docType), item.place].filter(Boolean).join(" · ")}</p>
        <h2 className="font-serif text-[30px] leading-[1.05]">
          {item.title}
          {item.year ? `, ${item.year}` : ""}
        </h2>
        {names && <p className="text-[13px] text-ink-2">{names}</p>}
      </div>

      <form action={action} className="flex flex-col gap-2">
        <label htmlFor={`transcript-${item.id}`} className="text-xs tracking-[0.08em] text-ink-3 uppercase">
          Prepis
        </label>
        <textarea
          id={`transcript-${item.id}`}
          name="transcript"
          rows={6}
          defaultValue={item.transcript ?? ""}
          placeholder="Prepíšte, čo je v dokumente – pomôže to hľadaniu a ďalším generáciám."
          className="rounded-control border border-edge-2 bg-panel-deep p-3 text-sm leading-relaxed text-ink outline-none focus:border-edge-3"
        />
        <div className="flex items-center justify-between gap-3">
          <span aria-live="polite" className={`text-[13px] ${state && !state.ok ? "text-[#f3c2c9]" : "text-ink-3"}`}>
            {state ? (state.ok ? state.message : state.error) : ""}
          </span>
          <button type="submit" disabled={pending} className="min-h-10 rounded-control bg-raised px-4 text-sm hover:bg-edge-2 disabled:opacity-60">
            {pending ? "Ukladám…" : "Uložiť prepis"}
          </button>
        </div>
      </form>

      <div className="flex flex-wrap gap-2">
        {item.people[0] && (
          <Link href={`/osoba/${item.people[0]}`} className="flex min-h-11 flex-1 items-center justify-center rounded-control bg-accent text-sm font-semibold text-night">
            Profil osoby
          </Link>
        )}
        <a href={mediaUrl(item.id, "download")} className="flex min-h-11 flex-1 items-center justify-center rounded-control border border-edge-2 text-sm">
          Stiahnuť
        </a>
      </div>
    </aside>
  );
}

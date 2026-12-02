import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Check, ChevronLeft, FileText, Link2, Pencil, PencilLine, Plus, ScrollText, Upload, X } from "lucide-react";
import { Avatar } from "@/components/avatar";
import { PageBody } from "@/components/page-body";
import { PhotoLightbox, PhotoThumbs } from "@/components/person/photo-lightbox";
import { Portrait } from "@/components/person/portrait";
import { StoryCollapse } from "@/components/person/story-collapse";
import { CouplePrompt, type CouplePair } from "@/components/person/couple-prompt";
import { getChanges, getFamilyGraph, getMedia, getPersonDetail, getPersonStory } from "@/lib/data";
import { formatTimestamp, yearOf } from "@/lib/dates";
import { childrenOf, indexFamily, parentsOf, partnersOf, siblingsOf, type FamilyIndex } from "@/lib/family";
import { relationshipToViewer } from "@/lib/kinship";
import { lifeEvents, type LifeEvent } from "@/lib/life-events";
import { docTypeLabel, isImage, portraitFirst } from "@/lib/media";
import { isBlankPageBody } from "@/lib/page-content";
import { ageLine, documentsLabel, mediaCountLabel, personFacts, type Fact } from "@/lib/person-facts";
import { displayName, initials, lifeStatuses, lifespan, needsName, type LifeStatus } from "@/lib/people";
import { tagViews } from "@/lib/photo-tag-views";
import { getPhotoTags } from "@/lib/photo-tags-data";
import { arePartners, coParentsWithoutPartnership } from "@/lib/relations";
import { storyPrompts } from "@/lib/story-prompts";
import { getViewerId } from "@/lib/viewer";

async function load(params: PageProps<"/osoba/[id]">["params"]) {
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const graph = await getFamilyGraph();
  const index = indexFamily(graph);
  const person = index.byId.get(id);
  if (!person) notFound();
  return { id, index, person };
}

export async function generateMetadata({ params }: PageProps<"/osoba/[id]">): Promise<Metadata> {
  const { person } = await load(params);
  return { title: displayName(person) };
}

function familyGroups(index: FamilyIndex, id: number) {
  const person = index.byId.get(id)!;
  const partners = partnersOf(index, id);
  const partnerTitle =
    partners.length === 0
      ? ""
      : partners.every(({ partnership }) => partnership.kind === "partner")
        ? person.gender === "Ž" ? "Partner" : "Partnerka"
        : person.gender === "Ž" ? "Manžel" : "Manželka";
  return [
    { title: "Rodičia", ids: parentsOf(index, id) },
    { title: partners.length > 1 ? `${partnerTitle} a partneri` : partnerTitle, ids: partners.map((partner) => partner.id) },
    { title: "Deti", ids: childrenOf(index, id) },
    { title: "Súrodenci", ids: siblingsOf(index, id) },
  ].filter((group) => group.ids.length > 0);
}

/** Rodičia so spoločným dieťaťom bez zapísaného vzťahu: osoba a jej „spolurodič“, aj jej vlastní rodičia. */
function couplePairs(index: FamilyIndex, id: number): CouplePair[] {
  const person = index.byId.get(id)!;
  const name = (personId: number) => displayName(index.byId.get(personId)!);
  const pairs: CouplePair[] = coParentsWithoutPartnership(index.graph, id)
    .filter(({ otherId }) => index.byId.has(otherId))
    .map(({ otherId, childIds }) => ({
      a: id,
      b: otherId,
      question: `Sú ${name(id)} a ${name(otherId)} pár?`,
      context: `Spoločné ${childIds.length === 1 ? "dieťa" : "deti"}: ${childIds.map(name).join(", ")}`,
    }));
  const { fatherId, motherId } = person;
  if (fatherId !== null && motherId !== null && index.byId.has(fatherId) && index.byId.has(motherId) && !arePartners(index.graph, fatherId, motherId)) {
    pairs.push({
      a: motherId,
      b: fatherId,
      question: `Sú ${name(motherId)} a ${name(fatherId)} pár?`,
      context: `Rodičia osoby ${name(id)} – zatiaľ bez zapísaného manželstva`,
    });
  }
  return pairs;
}

const EVENT_DOT: Record<LifeEvent["kind"], string> = {
  birth: "bg-ink",
  wedding: "border-2 border-parent",
  child: "bg-ink",
  death: "border-2 border-muted",
};

export default async function PersonPage({ params, searchParams }: PageProps<"/osoba/[id]">) {
  const [{ id, index, person }, viewerId, query] = await Promise.all([load(params), getViewerId(), searchParams]);
  const justAdded = query.pridane === "1";
  const linkedId = Number(query.prepojene);
  if (viewerId === null) redirect("/kto-ste");
  const [detail, media, [lastChange]] = await Promise.all([
    getPersonDetail(id),
    getMedia({ personId: id }),
    getChanges({ personId: id, limit: 1 }),
  ]);
  if (!detail) notFound();
  const photos = media.filter((item) => item.kind === "photo" && isImage(item));
  const [story, photoTags] = await Promise.all([getPersonStory(detail.uuid), getPhotoTags(photos.map((photo) => photo.id))]);
  const hasStory = !isBlankPageBody(story.body);
  const storyAuthor = story.updatedBy !== null ? index.byId.get(story.updatedBy) : undefined;

  const statuses = lifeStatuses(index);
  const status = statuses.get(id) ?? "alive";
  const name = displayName(person);
  const role = relationshipToViewer(viewerId, id, index);
  const tile = ({ id, kind, title, year, place, source, contentType, hasThumb }: (typeof media)[number]) => ({ id, kind, title, year, place, source, contentType, hasThumb });
  // Ilustračný obrázok prvý – rovnaké poradie v portréte, mriežke aj lightboxe. Vzťahy k označeným
  // sa počítajú raz pre všetky fotky (osoba profilu je skoro na každej).
  const relations = new Map<number, string>();
  const orderedPhotos = portraitFirst(photos.map((photo) => photo.id), person.portraitId).map((photoId) => {
    const photo = photos.find((item) => item.id === photoId)!;
    return { ...tile(photo), tags: tagViews(photoTags[photo.id] ?? [], index, viewerId, relations) };
  });
  // Videá za fotkami: v mriežke aj lightboxe, nie v portréte (ilustračný obrázok je len fotka) a bez označení na mieste.
  const videos = media.filter((item) => item.kind === "video").map((item) => ({ ...tile(item), tags: [] }));
  const gallery = [...orderedPhotos, ...videos];
  const chosenId = detail.portraitMediaId === person.portraitId ? person.portraitId : null;
  const documents = media.filter((item) => item.kind === "document");
  const events = lifeEvents(index, id, viewerId, detail.burialPlace);
  const groups = familyGroups(index, id);
  const pairs = couplePairs(index, id);
  const linked = index.byId.get(linkedId);
  const age = ageLine(person, status);
  const author = lastChange?.authorId ? index.byId.get(lastChange.authorId) : undefined;

  const birthYear = yearOf(person.birthText);
  const deathYear = yearOf(person.deathText);
  const subtitle = [
    [person.birthPlace, birthYear].filter(Boolean).join(" "),
    status === "deceased" ? [person.deathPlace, deathYear].filter(Boolean).join(" ") || "?" : "",
  ]
    .filter(Boolean)
    .join(" – ");

  const facts: Fact[] = [
    ...personFacts(person, index, status).filter((fact) => !["Manželka", "Manžel", "Partner", "Partnerka"].includes(fact.label)),
  ];
  if (status === "deceased") {
    facts.push({ label: person.gender === "Ž" ? "Pochovaná" : "Pochovaný", value: detail.burialPlace ?? "doplniť", missing: !detail.burialPlace });
  }
  facts.push({ label: "Povolanie", value: person.occupation ?? "doplniť", missing: !person.occupation });
  if (detail.residence) facts.push({ label: "Bydlisko", value: detail.residence });
  if (detail.phone) facts.push({ label: "Telefón", value: detail.phone });
  if (detail.email) facts.push({ label: "E-mail", value: detail.email });
  facts.push({
    label: videos.length > 0 ? "Fotky, videá a dokumenty" : "Fotky a dokumenty",
    value: `${mediaCountLabel(photos.length, videos.length)} · ${documentsLabel(documents.length)}`,
  });

  const familyCard = (memberId: number) => {
    const member = index.byId.get(memberId)!;
    const memberStatus: LifeStatus = statuses.get(memberId) ?? "alive";
    const meta = [
      member.birthSurname && member.birthSurname !== member.surname ? `rod. ${member.birthSurname}` : "",
      lifespan(member, memberStatus),
      member.birthPlace ?? "",
    ]
      .filter(Boolean)
      .join(" · ");
    return (
      <Link
        key={memberId}
        href={`/osoba/${memberId}`}
        className="flex min-h-[60px] items-center gap-3 rounded-card border border-edge-2 bg-panel-deep px-3 py-2 hover:border-edge-3"
      >
        <Avatar initials={initials(member)} portraitId={member.portraitId} status={memberStatus} highlight={memberId === viewerId} />
        <span className="flex min-w-0 flex-col">
          <span className="truncate font-serif text-lg leading-tight">{displayName(member)}</span>
          <span className="truncate text-xs text-ink-3">{meta || (needsName(member) ? "doplniť meno" : "")}</span>
        </span>
      </Link>
    );
  };

  const actions = (
    <div className="flex flex-wrap gap-2">
      <Link href={`/?stred=${id}`} className="flex min-h-11 items-center gap-2 rounded-control bg-accent px-4 text-sm font-semibold text-night hover:bg-[#f0bd5e]">
        Zobraziť v súhvezdí
      </Link>
      {id !== viewerId && (
        <Link href={`/?vyber=${id}&vztah=1`} className="flex min-h-11 items-center gap-2 rounded-control border border-edge-2 px-4 text-sm font-medium hover:border-edge-3">
          <Link2 size={16} strokeWidth={1.6} aria-hidden="true" />
          Ako sme príbuzní
        </Link>
      )}
      <Link href={`/osoba/${id}/upravit`} className="flex min-h-11 items-center gap-2 rounded-control bg-raised px-4 text-sm font-medium hover:bg-edge-2">
        <PencilLine size={16} strokeWidth={1.6} aria-hidden="true" />
        Doplniť údaje
      </Link>
      <Link href={`/pridat?k=${id}`} className="flex min-h-11 items-center gap-2 rounded-control border border-edge-2 px-4 text-sm font-medium hover:border-edge-3">
        <Plus size={16} strokeWidth={1.6} aria-hidden="true" />
        Pridať príbuzného
      </Link>
    </div>
  );

  return (
    <div className="relative">
      {/* Mobil: profil ako list vytiahnutý nad súhvezdie. */}
      <svg width="100%" height="96" viewBox="0 0 390 96" preserveAspectRatio="xMidYMid slice" className="md:hidden" aria-hidden="true">
        <g stroke="#9DA9E8" strokeWidth="1" opacity="0.5">
          <path d="M195 90L142 30M195 90L247 30M142 30L60 12M247 30L330 12" />
        </g>
        <circle cx="142" cy="30" r="16" fill="#E8B04B" opacity="0.25" />
        <circle cx="142" cy="30" r="6" fill="none" stroke="#E8B04B" strokeWidth="2" />
        <circle cx="247" cy="30" r="5" fill="#F2EAD8" />
        <circle cx="195" cy="90" r="8" fill="#E8B04B" />
      </svg>

      <div className="-mt-4 rounded-t-[28px] border-t border-edge-2 bg-panel px-4 pt-3 pb-10 md:mt-0 md:rounded-none md:border-0 md:bg-transparent md:p-0">
        <div className="flex items-center justify-between md:hidden">
          <span className="mx-auto h-1 w-10 rounded-full bg-edge-3" aria-hidden="true" />
          <Link href={`/?vyber=${id}`} aria-label="Zavrieť profil" className="-mr-1 flex size-11 items-center justify-center rounded-full">
            <X size={20} strokeWidth={1.6} aria-hidden="true" />
          </Link>
        </div>

        <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-10 md:px-6 md:pt-6 md:pb-16">
          <Link href={`/?vyber=${id}`} className="hidden items-center gap-1.5 self-start text-sm text-ink-2 hover:text-ink md:flex">
            <ChevronLeft size={16} strokeWidth={1.6} aria-hidden="true" />
            Späť do súhvezdia
          </Link>

          {justAdded && (
            <div role="status" className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-card border border-child/40 bg-panel-deep px-4 py-3 text-sm">
              <span className="flex items-center gap-2 text-child">
                <Check size={16} strokeWidth={2} aria-hidden="true" /> {name} je v rodokmeni.
              </span>
              <Link href={`/pridat?k=${id}`} className="text-ink-2 underline underline-offset-[3px] hover:text-ink">
                Pridať ďalšieho príbuzného
              </Link>
              <Link href={`/osoba/${id}/upravit`} className="text-ink-2 underline underline-offset-[3px] hover:text-ink">
                Doplniť údaje
              </Link>
            </div>
          )}

          {linked && (
            <div role="status" className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-card border border-child/40 bg-panel-deep px-4 py-3 text-sm">
              <span className="flex items-center gap-2 text-child">
                <Check size={16} strokeWidth={2} aria-hidden="true" /> {displayName(linked)} je {linked.gender === "Ž" ? "prepojená" : "prepojený"} s osobou {name}.
              </span>
              <Link href={`/pridat?k=${id}`} className="text-ink-2 underline underline-offset-[3px] hover:text-ink">
                Pridať ďalšieho príbuzného
              </Link>
            </div>
          )}

          <section className="flex flex-wrap items-stretch gap-6 md:gap-10">
            <div className="w-full md:max-w-[460px] md:flex-[1_1_380px]">
              <Portrait
                personId={id}
                initials={initials(person)}
                photoIds={orderedPhotos.map((photo) => photo.id)}
                chosenId={chosenId}
              />
              <PhotoLightbox personId={id} photos={gallery} chosenId={chosenId} />
            </div>

            <div className="flex min-w-0 flex-[999_1_520px] flex-col gap-6 md:pt-3">
              <div className="flex flex-wrap gap-2">
                <span className="rounded-full bg-accent px-3 py-1 text-xs font-medium text-night">{role}</span>
                {needsName(person) && <span className="rounded-full border border-edge-2 px-3 py-0.5 text-xs text-ink-2">doplniť meno</span>}
              </div>
              <h1 className="font-serif text-[52px] leading-[0.95] tracking-[-0.01em] md:text-[88px]">{name}</h1>
              {(subtitle || age) && (
                <p className="font-serif text-xl text-ink-2 italic md:text-[26px]">{[subtitle, age].filter(Boolean).join(" · ")}</p>
              )}

              <dl className="grid grid-cols-1 gap-px overflow-hidden rounded-2xl border border-edge bg-edge sm:grid-cols-[repeat(auto-fit,minmax(200px,1fr))]">
                {facts.map((fact) => (
                  <div key={fact.label} className="bg-panel-deep px-[18px] py-4">
                    <dt className="text-xs text-ink-3">{fact.label}</dt>
                    <dd className={`mt-1.5 text-[15px] ${fact.missing ? "text-muted italic" : ""}`}>{fact.value}</dd>
                  </div>
                ))}
              </dl>

              {actions}

              <p className="text-[13px] text-ink-3">
                {lastChange ? (
                  <>
                    Naposledy upravil{author?.gender === "Ž" ? "a" : ""} {author ? displayName(author) : "neznámy"} ·{" "}
                    {formatTimestamp(lastChange.at)} ·{" "}
                  </>
                ) : (
                  <>Zatiaľ bez úprav · </>
                )}
                <Link href={`/historia?osoba=${id}`} className="text-ink-2 underline underline-offset-[3px] hover:text-ink">
                  História zmien
                </Link>
              </p>
            </div>
          </section>

          <section id="pribeh" aria-labelledby="pribeh-nadpis" className="flex scroll-mt-6 flex-col gap-5">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <h2 id="pribeh-nadpis" className="font-serif text-[34px] leading-none">
                Príbeh
              </h2>
              {hasStory && (
                <Link
                  href={`/osoba/${id}/pribeh`}
                  className="flex min-h-11 items-center gap-2 rounded-control border border-edge-2 px-4 text-sm hover:border-edge-3"
                >
                  <Pencil size={16} strokeWidth={1.6} aria-hidden="true" />
                  Upraviť
                </Link>
              )}
            </div>
            {hasStory ? (
              <div className="flex max-w-3xl flex-col gap-3">
                <StoryCollapse>
                  <PageBody body={story.body} className="page-content-nested" />
                </StoryCollapse>
                {story.updatedAt && (
                  <p className="text-[13px] text-ink-3">
                    Naposledy upravil{storyAuthor?.gender === "Ž" ? "a" : ""} {storyAuthor ? displayName(storyAuthor) : "neznámy"} ·{" "}
                    {formatTimestamp(story.updatedAt)}
                  </p>
                )}
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-dashed border-edge-3 p-5">
                <ScrollText size={28} strokeWidth={1.4} className="text-ink-3" aria-hidden="true" />
                <div className="min-w-[200px] flex-1">
                  <p className="text-[15px]">Napíšte príbeh – {name}</p>
                  <p className="text-[13px] text-ink-3">
                    Napríklad {storyPrompts(person.gender).join(", ")}. Pridať môže každý z rodiny.
                  </p>
                </div>
                <Link
                  href={`/osoba/${id}/pribeh`}
                  className="flex min-h-11 items-center gap-2 rounded-control border border-edge-2 px-4 text-sm hover:border-edge-3"
                >
                  <PencilLine size={16} strokeWidth={1.6} aria-hidden="true" />
                  Napísať príbeh
                </Link>
              </div>
            )}
          </section>

          {(groups.length > 0 || pairs.length > 0) && (
            <section aria-labelledby="rodina" className="flex flex-col gap-5">
              <h2 id="rodina" className="font-serif text-[34px] leading-none">
                Rodina
              </h2>
              {pairs.map((pair) => (
                <CouplePrompt key={`${pair.a}-${pair.b}`} pair={pair} />
              ))}
              <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-4">
                {groups.map((group) => (
                  <div key={group.title} className="flex flex-col gap-2.5">
                    <p className="text-xs tracking-[0.08em] text-ink-3 uppercase">{group.title}</p>
                    {group.ids.map(familyCard)}
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
            <div aria-labelledby="cesta" className="flex flex-col gap-5">
              <h2 id="cesta" className="font-serif text-[34px] leading-none">
                Životná cesta
              </h2>
              {events.length === 0 ? (
                <p className="text-sm text-ink-3">Zatiaľ nepoznáme žiadne dátumy. <Link className="underline" href={`/osoba/${id}/upravit`}>Doplniť</Link></p>
              ) : (
                <ol className="flex flex-col">
                  {events.map((event, position) => (
                    <li key={`${event.kind}-${position}`} className="grid grid-cols-[52px_20px_minmax(0,1fr)] gap-3 pb-5 last:pb-0">
                      <span className="pt-0.5 text-right font-serif text-lg leading-none">{event.year ?? "?"}</span>
                      <span className="relative flex justify-center">
                        <span className={`mt-1 size-3 rounded-full ${event.isViewer ? "bg-accent" : EVENT_DOT[event.kind]}`} />
                        {position < events.length - 1 && <span className="absolute top-5 -bottom-5 w-px bg-edge-2" />}
                      </span>
                      <span className="flex flex-col gap-0.5">
                        <span className="text-[15px]">{event.what}</span>
                        {event.place && <span className="text-xs text-ink-3">{event.place}</span>}
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </div>

            <div className="flex flex-col gap-8">
              <div className="flex flex-col gap-4">
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                  <h2 className="font-serif text-[34px] leading-none">Fotky a videá</h2>
                  {gallery.length > 0 && (
                    <div className="flex items-center gap-4">
                      <Link href={`/galeria?osoba=${id}`} className="text-sm text-ink-2 hover:text-ink">
                        Všetkých {gallery.length}
                      </Link>
                      <Link
                        href={`/galeria?osoba=${id}&nahrat=1`}
                        className="flex min-h-11 items-center gap-2 rounded-control border border-edge-2 px-4 text-sm hover:border-edge-3"
                      >
                        <Upload size={16} strokeWidth={1.6} aria-hidden="true" />
                        Nahrať
                      </Link>
                    </div>
                  )}
                </div>
                {gallery.length === 0 ? (
                  <Link
                    href={`/galeria?osoba=${id}&nahrat=1`}
                    className="flex min-h-24 items-center justify-center gap-2 rounded-card border border-dashed border-edge-3 text-sm text-ink-2"
                  >
                    <Upload size={16} strokeWidth={1.6} aria-hidden="true" /> Nahrať prvú fotku alebo video
                  </Link>
                ) : (
                  <PhotoThumbs photos={gallery.slice(0, 10)} />
                )}
              </div>

              {documents.length === 0 ? (
                <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-dashed border-edge-3 p-5">
                  <FileText size={28} strokeWidth={1.4} className="text-ink-3" aria-hidden="true" />
                  <div className="min-w-[200px] flex-1">
                    <p className="text-[15px]">Pridajte prvý dokument</p>
                    <p className="text-[13px] text-ink-3">Rodný list, sobášny záznam alebo list. Pomôže doplniť chýbajúce údaje.</p>
                  </div>
                  <Link
                    href={`/dokumenty?nahrat=1&osoba=${id}`}
                    className="flex min-h-11 items-center rounded-control border border-edge-2 px-4 text-sm hover:border-edge-3"
                  >
                    Nahrať dokument
                  </Link>
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                    <h2 className="font-serif text-[34px] leading-none">Dokumenty</h2>
                    <Link
                      href={`/dokumenty?nahrat=1&osoba=${id}`}
                      className="flex min-h-11 items-center gap-2 rounded-control border border-edge-2 px-4 text-sm hover:border-edge-3"
                    >
                      <Upload size={16} strokeWidth={1.6} aria-hidden="true" />
                      Nahrať dokument
                    </Link>
                  </div>
                  {documents.map((document) => (
                    <Link
                      key={document.id}
                      href={`/dokumenty?dokument=${document.id}`}
                      className="flex items-center gap-3 rounded-card border border-edge-2 bg-panel-deep px-4 py-3 hover:border-edge-3"
                    >
                      <FileText size={20} strokeWidth={1.4} className="text-ink-3" aria-hidden="true" />
                      <span className="flex min-w-0 flex-col">
                        <span className="truncate text-[15px]">{document.title}</span>
                        <span className="text-xs text-ink-3">
                          {[docTypeLabel(document.docType), document.year, document.place].filter(Boolean).join(" · ")}
                        </span>
                      </span>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </section>

          {detail.notes && (
            <section className="flex flex-col gap-2 rounded-2xl bg-panel-deep p-5">
              <h2 className="text-xs tracking-[0.08em] text-ink-3 uppercase">Poznámka a zdroj</h2>
              <p className="text-[15px] leading-relaxed text-ink-2">{detail.notes}</p>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

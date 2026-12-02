"use client";

import { useState, ViewTransition } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { ChevronUp, Crosshair, Plus, X } from "lucide-react";
import type { FamilyIndex, Person } from "@/lib/family";
import { relationshipToViewer } from "@/lib/kinship";
import { mediaUrl } from "@/lib/media";
import { ageLine, personFacts, photosLabel } from "@/lib/person-facts";
import { displayName, firstName, initials, lifespan, needsName, type LifeStatus } from "@/lib/people";
import { EASE_OUT } from "./theme";

type Props = {
  person: Person;
  index: FamilyIndex;
  viewerId: number;
  centerId: number;
  status: LifeStatus;
  relationPath: number[] | null;
  onCenter: (id: number) => void;
  onHowRelated: (id: number) => void;
  onClose: () => void;
  /** Na mobile začať zbalene (len meno) – pri automatickom výbere po načítaní. */
  minimized?: boolean;
};

export function PersonPanel(props: Props) {
  const { person, index, viewerId, centerId, status, relationPath, onCenter, onHowRelated } = props;
  const role = relationshipToViewer(viewerId, person.id, index);
  const age = ageLine(person, status);
  const facts = personFacts(person, index, status);
  const name = displayName(person);
  const isViewer = person.id === viewerId;
  const pathNames = relationPath?.map((id) => (id === viewerId ? "vy" : firstName(index.byId.get(id)!)));

  const centerButton =
    person.id === centerId ? null : (
      <button
        type="button"
        onClick={() => onCenter(person.id)}
        className="flex min-h-11 flex-[1_1_100%] items-center justify-center gap-2 rounded-control bg-raised text-sm font-medium hover:bg-edge-2"
      >
        <Crosshair size={16} strokeWidth={1.6} aria-hidden="true" />
        Dať do stredu
      </button>
    );

  const relation = (
    <AnimatePresence>
      {pathNames && pathNames.length > 1 && (
        <motion.p
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25, ease: EASE_OUT }}
          className="text-[13px] leading-relaxed text-ink-2"
        >
          {pathNames.map((part, position) => (
            <span key={`${part}-${position}`}>
              {position > 0 && <span className="px-1 text-accent">→</span>}
              {part}
            </span>
          ))}
        </motion.p>
      )}
    </AnimatePresence>
  );

  return (
    <>
      {/* Desktop: panel vpravo */}
      <aside
        aria-label="Vybraná osoba"
        className="absolute top-6 right-6 z-10 hidden max-h-[calc(100%-120px)] w-[340px] max-w-[calc(100%-48px)] flex-col gap-4 overflow-y-auto rounded-panel border border-edge-2 bg-panel p-4 md:flex"
      >
        <ViewTransition name={`portrait-${person.id}`} share="morph" default="none">
          <div className="relative flex h-[188px] items-center justify-center overflow-hidden rounded-card bg-raised">
          <svg className="absolute inset-0 size-full" viewBox="0 0 308 188" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
            <g fill="#F2EAD8" opacity="0.35">
              <circle cx="30" cy="30" r="1" />
              <circle cx="260" cy="40" r="1.3" />
              <circle cx="200" cy="150" r="1" />
              <circle cx="70" cy="140" r="1.2" />
              <circle cx="150" cy="20" r="0.8" />
            </g>
          </svg>
          {person.portraitId ? (
            // eslint-disable-next-line @next/next/no-img-element -- súkromné fotky cez /api/media
            <img src={mediaUrl(person.portraitId, "thumb")} alt="" className="absolute inset-0 size-full object-cover" />
          ) : (
            <span className="relative font-serif text-[64px] tracking-[0.02em] text-portrait">{initials(person)}</span>
          )}
          {person.photoCount > 0 && (
            <span className="absolute right-3 bottom-3 rounded-full bg-ink px-2.5 py-1 text-xs font-medium text-night">
              {photosLabel(person.photoCount)}
            </span>
          )}
          </div>
        </ViewTransition>
        <div className="flex flex-col gap-1">
          <span className="self-start rounded-full bg-accent px-2.5 py-0.5 text-xs font-medium text-night">{role}</span>
          <h2 className="mt-1 font-serif text-[34px] leading-[1.05]">
            {name}
            {needsName(person) && <span className="ml-2 align-middle font-sans text-xs text-ink-3">doplniť meno</span>}
          </h2>
          {age && <p className="text-[13px] text-ink-3">{age}</p>}
        </div>
        <dl className="grid grid-cols-[92px_minmax(0,1fr)] gap-x-3 gap-y-2 text-[13px]">
          {facts.map((fact, position) => (
            <div key={`${fact.label}-${position}`} className="contents">
              <dt className="text-ink-3">{fact.label}</dt>
              <dd className={fact.missing ? "text-muted italic" : ""}>{fact.value}</dd>
            </div>
          ))}
        </dl>
        {relation}
        <div className="flex flex-wrap gap-2">
          <Link
            href={`/osoba/${person.id}`}
            className="flex min-h-11 flex-1 items-center justify-center rounded-control bg-accent text-sm font-semibold text-night hover:bg-[#f0bd5e]"
          >
            Otvoriť profil
          </Link>
          {!isViewer && (
            <button
              type="button"
              onClick={() => onHowRelated(person.id)}
              aria-pressed={Boolean(relationPath)}
              className="min-h-11 flex-1 rounded-control border border-edge-2 text-sm font-medium hover:border-edge-3"
            >
              Ako sme príbuzní
            </button>
          )}
          {centerButton}
        </div>
        <Link href={`/pridat?k=${person.id}`} className="flex min-h-10 items-center justify-center gap-1.5 text-[13px] text-ink-2 hover:text-ink">
          <Plus size={14} strokeWidth={1.8} aria-hidden="true" />
          Pridať príbuzného
        </Link>
      </aside>

      <MobileSheet {...props} role={role} name={name} relation={relation} />
    </>
  );
}

function MobileSheet({
  person,
  centerId,
  viewerId,
  status,
  relationPath,
  onCenter,
  onHowRelated,
  onClose,
  role,
  name,
  relation,
  minimized = false,
}: Props & { role: string; name: string; relation: React.ReactNode }) {
  // mini = len meno (po načítaní, aby panel nezakrýval súhvezdie), normal = s tlačidlami, full = aj príbuzenstvo a pridanie.
  const [size, setSize] = useState<"mini" | "normal" | "full">(minimized ? "mini" : "normal");
  const expanded = size === "full";
  const mini = size === "mini";
  const meta = [role, lifespan(person, status), person.photoCount > 0 ? photosLabel(person.photoCount) : ""]
    .filter(Boolean)
    .join(" · ");

  return (
    <motion.section
      aria-label="Vybraná osoba"
      key={person.id}
      initial={{ y: 40, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.3, ease: EASE_OUT }}
      drag="y"
      dragConstraints={{ top: 0, bottom: 0 }}
      dragElastic={0.2}
      onDragEnd={(_, info) => {
        if (info.offset.y < -40) setSize(mini ? "normal" : "full");
        else if (info.offset.y > 60) {
          if (expanded) setSize("normal");
          else onClose();
        }
      }}
      className={`fixed inset-x-0 bottom-(--tab-bar-h) z-20 flex flex-col gap-3 rounded-t-3xl border-t border-edge-2 bg-panel px-4 pt-2.5 md:hidden ${mini ? "pb-3" : "pb-4"}`}
    >
      <button
        type="button"
        onClick={() => setSize(size === "normal" ? "full" : "normal")}
        aria-label={expanded ? "Zbaliť" : "Rozbaliť"}
        aria-expanded={expanded}
        className="flex h-5 items-center justify-center self-stretch"
      >
        <span className="h-1 w-10 rounded-full bg-edge-3" />
      </button>
      <div className="flex items-center gap-3">
        <span
          className={`relative flex flex-none items-center justify-center overflow-hidden bg-edge-2 font-serif text-portrait ${
            mini ? "size-10 rounded-xl text-lg" : "size-[52px] rounded-2xl text-[22px]"
          }`}
        >
          {person.portraitId ? (
            // eslint-disable-next-line @next/next/no-img-element -- súkromné fotky cez /api/media
            <img src={mediaUrl(person.portraitId, "thumb")} alt="" className="absolute inset-0 size-full object-cover" />
          ) : (
            initials(person)
          )}
        </span>
        {mini ? (
          <button type="button" onClick={() => setSize("normal")} className="flex min-w-0 flex-1 flex-col text-left">
            <span className="truncate font-serif text-xl leading-[1.1]">{name}</span>
            <span className="truncate text-xs text-ink-3">{meta}</span>
          </button>
        ) : (
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate font-serif text-2xl leading-[1.1]">{name}</span>
            <span className="truncate text-xs text-ink-3">{meta}</span>
          </span>
        )}
        {mini ? (
          <button
            type="button"
            onClick={() => setSize("normal")}
            aria-label={`Zobraziť ${name}`}
            className="flex size-11 flex-none items-center justify-center rounded-control border border-edge-2"
          >
            <ChevronUp size={18} strokeWidth={1.6} aria-hidden="true" />
          </button>
        ) : person.id !== centerId ? (
          <button
            type="button"
            onClick={() => onCenter(person.id)}
            aria-label={`Dať ${name} do stredu`}
            className="flex size-11 flex-none items-center justify-center rounded-control border border-edge-2"
          >
            <Crosshair size={18} strokeWidth={1.6} aria-hidden="true" />
          </button>
        ) : (
          <button
            type="button"
            onClick={onClose}
            aria-label="Zavrieť"
            className="flex size-11 flex-none items-center justify-center rounded-control border border-edge-2"
          >
            <X size={18} strokeWidth={1.6} aria-hidden="true" />
          </button>
        )}
      </div>
      {expanded && relation}
      <div className={mini ? "hidden" : "flex gap-2"}>
        <Link
          href={`/osoba/${person.id}`}
          className="flex min-h-11 flex-1 items-center justify-center rounded-control bg-accent text-sm font-semibold text-night"
        >
          Otvoriť profil
        </Link>
        {person.id !== viewerId && (
          <button
            type="button"
            onClick={() => {
              onHowRelated(person.id);
              setSize("full");
            }}
            aria-pressed={Boolean(relationPath)}
            className="min-h-11 flex-1 rounded-control border border-edge-2 text-sm"
          >
            Ako sme príbuzní
          </button>
        )}
      </div>
      {expanded && (
        <Link href={`/pridat?k=${person.id}`} className="flex min-h-11 items-center justify-center gap-1.5 rounded-control border border-dashed border-edge-3 text-sm text-ink-2">
          <Plus size={14} strokeWidth={1.8} aria-hidden="true" />
          Pridať príbuzného
        </Link>
      )}
    </motion.section>
  );
}

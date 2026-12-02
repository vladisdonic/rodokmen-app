"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Plus, Unlink } from "lucide-react";
import { unlinkRelative } from "@/app/actions/edits";
import { Avatar } from "@/components/avatar";
import type { LifeStatus } from "@/lib/people";
import type { UnlinkRelation } from "@/lib/relations";

export type FamilyLinkRow = {
  relation: UnlinkRelation;
  label: string;
  member: { id: number; name: string; initials: string; portraitId: string | null; status: LifeStatus; meta: string } | null;
};

const button = "min-h-10 rounded-control border border-edge-2 px-3.5 text-sm hover:border-edge-3 disabled:opacity-60";

function Row({ personId, personName, row }: { personId: number; personName: string; row: FamilyLinkRow }) {
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const { member } = row;

  const unlink = () =>
    startTransition(async () => {
      const result = await unlinkRelative(personId, { relation: row.relation, other: member!.id });
      if (!result.ok) setError(result.error);
      else setConfirming(false);
    });

  return (
    <li className="flex flex-col gap-2 rounded-card border border-edge-2 bg-panel-deep px-3 py-2.5">
      <div className="flex min-h-11 items-center gap-3">
        {member ? (
          <Link href={`/osoba/${member.id}`} className="flex min-w-0 flex-1 items-center gap-3">
            <Avatar initials={member.initials} portraitId={member.portraitId} status={member.status} />
            <span className="flex min-w-0 flex-col">
              <span className="text-xs text-ink-3">{row.label}</span>
              <span className="truncate font-serif text-lg leading-tight">{member.name}</span>
            </span>
          </Link>
        ) : (
          <span className="flex min-w-0 flex-1 flex-col pl-1">
            <span className="text-xs text-ink-3">{row.label}</span>
            <span className="text-sm text-muted italic">nezapísaný/á</span>
          </span>
        )}
        {member ? (
          !confirming && (
            <button type="button" onClick={() => setConfirming(true)} className={`${button} flex items-center gap-1.5 text-ink-2`}>
              <Unlink size={15} strokeWidth={1.6} aria-hidden="true" />
              Odpojiť
            </button>
          )
        ) : (
          <Link href={`/pridat?k=${personId}&vztah=${row.relation}`} className={`${button} flex items-center gap-1.5 text-ink-2`}>
            <Plus size={15} strokeWidth={1.8} aria-hidden="true" />
            Doplniť
          </Link>
        )}
      </div>
      {confirming && member && (
        <div role="alert" className="flex flex-col gap-2.5 rounded-control bg-[#3a1f2a] px-3 py-2.5 text-[13px] text-[#f3c2c9]">
          <span className="flex-1">
            Odpojiť väzbu {personName} – {member.name} ({row.label.toLowerCase()})? Obe osoby ostanú v rodokmeni a zmena sa dá vrátiť v histórii.
          </span>
          <span className="flex gap-2">
            <button type="button" onClick={unlink} disabled={pending} className={`${button} border-[#f3c2c9]/40 text-[#f3c2c9]`}>
              {pending ? "Odpájam…" : "Áno, odpojiť"}
            </button>
            <button type="button" onClick={() => setConfirming(false)} disabled={pending} className={`${button} border-transparent`}>
              Nie
            </button>
          </span>
        </div>
      )}
      {error && <p role="alert" className="text-[13px] text-[#f3c2c9]">{error}</p>}
    </li>
  );
}

/** Väzby osoby na jednom mieste: odpojiť zle zapísanú väzbu alebo doplniť chýbajúceho rodiča. */
export function FamilyLinks({ personId, personName, rows }: { personId: number; personName: string; rows: FamilyLinkRow[] }) {
  return (
    <ul className="grid items-start gap-2 md:grid-cols-2">
      {rows.map((row) => (
        <Row key={`${row.relation}-${row.member?.id ?? "empty"}`} personId={personId} personName={personName} row={row} />
      ))}
    </ul>
  );
}

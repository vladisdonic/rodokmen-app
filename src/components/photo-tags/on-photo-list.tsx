"use client";

import { useState } from "react";
import Link from "next/link";
import { Plus, ScanFace, X } from "lucide-react";
import { tagPerson } from "@/app/actions/edits";
import { FormStatus } from "@/components/form-status";
import { PersonPicker } from "@/components/person-picker";
import { taggedPersonIds, type TagView } from "@/lib/photo-tag-views";
import type { SearchItem } from "@/lib/search";
import { removeTag, useSave } from "./tag-actions";

type Props = {
  /** „Na fotke“, pri videu „Na videu“. */
  heading?: string;
  mediaId: string;
  tags: TagView[];
  people: SearchItem[];
  /** Riadok zvýraznený z fotky (myš nad tvárou). */
  highlighted: string | null;
  onHighlight: (key: string | null) => void;
  /** Otvorí editor označení na fotke (len pri fotkách). */
  onOpenEditor?: () => void;
};

/** Zoznam „Na fotke“ pod fotkou v galérii: osoby z rodokmeňa aj ľudia mimo neho s poznámkou. */
export function OnPhotoList({ heading = "Na fotke", mediaId, tags, people, highlighted, onHighlight, onOpenEditor }: Props) {
  const [tagging, setTagging] = useState(false);
  const { pending, result, save } = useSave();

  return (
    <div className="flex flex-col gap-2">
      <p className="text-xs tracking-[0.08em] text-ink-3 uppercase">{heading}</p>
      {tags.map((tag) => {
        const label = (
          <span className="truncate">
            {tag.name} <span className="text-ink-3">· {tag.detail}</span>
          </span>
        );
        return (
          <div
            key={tag.key}
            onPointerEnter={() => onHighlight(tag.key)}
            onPointerLeave={() => onHighlight(null)}
            onFocus={() => onHighlight(tag.key)}
            onBlur={() => onHighlight(null)}
            className={`flex min-h-11 items-center gap-2 rounded-control pr-1 pl-3 motion-safe:transition-colors ${
              highlighted === tag.key ? "bg-raised ring-1 ring-accent/60" : "bg-panel-deep"
            }`}
          >
            {tag.href ? (
              <Link href={tag.href} className="flex min-w-0 flex-1 items-center justify-between gap-2 py-2 text-sm">
                {label}
                <span className="flex-none text-xs text-accent">Profil ›</span>
              </Link>
            ) : (
              <span className="flex min-w-0 flex-1 py-2 text-sm">{label}</span>
            )}
            {tag.box && <ScanFace size={14} className="flex-none text-ink-3" aria-label="označená na fotke" />}
            <button
              type="button"
              aria-label={`Odobrať označenie ${tag.name}`}
              disabled={pending}
              onClick={() => save(() => removeTag(mediaId, tag))}
              className="flex size-9 flex-none items-center justify-center rounded-full text-ink-3 hover:text-ink"
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>
        );
      })}
      {tagging ? (
        <PersonPicker
          autoFocus
          items={people}
          exclude={taggedPersonIds(tags)}
          onPick={(person) => {
            setTagging(false);
            save(() => tagPerson(mediaId, person.id));
          }}
        />
      ) : (
        <div className="flex flex-wrap gap-2">
          {onOpenEditor && (
            <button
              type="button"
              onClick={onOpenEditor}
              className="flex min-h-11 items-center gap-2 rounded-control border border-edge-2 px-3 text-sm text-ink hover:border-accent"
            >
              <ScanFace size={16} aria-hidden="true" /> Označiť na fotke
            </button>
          )}
          <button
            type="button"
            onClick={() => setTagging(true)}
            className="flex min-h-11 items-center gap-2 rounded-control border border-dashed border-edge-3 px-3 text-sm text-ink-2"
          >
            <Plus size={16} aria-hidden="true" /> Označiť ďalšiu osobu
          </button>
        </div>
      )}
      <FormStatus state={result} />
    </div>
  );
}

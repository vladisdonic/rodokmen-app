"use client";

import { useState, useTransition } from "react";
import { removeGuest, setGuestBox, setPersonBox, untagPerson, type ActionResult } from "@/app/actions/edits";
import type { Box, PhotoTag } from "@/lib/photo-tags";

export const removeTag = (mediaId: string, tag: PhotoTag) =>
  tag.kind === "person" ? untagPerson(mediaId, tag.personId) : removeGuest(tag.guestId);

export const moveTag = (mediaId: string, tag: PhotoTag, box: Box) =>
  tag.kind === "person" ? setPersonBox(mediaId, tag.personId, box) : setGuestBox(tag.guestId, box);

/** Uloženie cez server action: `result` pre FormStatus, `after` sa zavolá len pri úspechu. */
export function useSave() {
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<ActionResult | null>(null);
  const save = (action: () => Promise<ActionResult>, after?: () => void) =>
    startTransition(async () => {
      const next = await action();
      setResult(next);
      if (next.ok) after?.();
    });
  return { pending, result, save };
}

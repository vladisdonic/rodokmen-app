"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getFamilyGraph } from "@/lib/data";
import { safeNext } from "@/lib/safe-next";
import { defaultPersonId } from "@/lib/viewer";
import { VIEWER_COOKIE, VIEWER_COOKIE_MAX_AGE } from "@/lib/cookies";

const schema = z.object({
  personId: z.coerce.number().int().positive().optional(),
  next: z.string().optional(),
});

/** Bez `personId` je to „Len sa pozerám“ – použije sa predvolená osoba. */
export async function chooseViewer(formData: FormData) {
  const parsed = schema.safeParse({
    personId: formData.get("personId") || undefined,
    next: formData.get("next") || undefined,
  });
  if (!parsed.success) redirect("/kto-ste");

  const graph = await getFamilyGraph();
  const requested = parsed.data.personId ?? defaultPersonId();
  const personId = graph.people.some((person) => person.id === requested) ? requested : defaultPersonId();

  (await cookies()).set(VIEWER_COOKIE, String(personId), {
    maxAge: VIEWER_COOKIE_MAX_AGE,
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
  });

  redirect(safeNext(parsed.data.next));
}

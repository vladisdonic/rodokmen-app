import { z } from "zod";
import { normalizeDateText } from "./dates";

/** Prázdne pole z formulára je null, nie "". */
export const optionalText = z
  .string()
  .trim()
  .max(2000, "Text je príliš dlhý (najviac 2000 znakov).")
  .transform((value) => (value === "" ? null : value))
  .nullable()
  .optional();

/** Dátum zjednotený na „D. M. RRRR“ (rok a text ako „zomrel“ ostávajú). */
export const dateText = optionalText.transform((value) => normalizeDateText(value ?? null));

/** Pridanie príbuzného: vzťah k osobe, základné údaje a pri partnerovi sobáš. */
export const relativeSchema = z.object({
  relation: z.enum(["father", "mother", "partner", "child", "sibling"]),
  given_name: z.string().trim().min(1, "Vyplňte aspoň krstné meno.").max(200),
  surname: z.string().trim().max(200).default(""),
  gender: z.enum(["M", "Ž", ""]).transform((value) => (value === "" ? null : value)),
  birth_text: dateText,
  birth_place: optionalText,
  other_parent: z.coerce.number().int().positive().optional(),
  kind: z.enum(["marriage", "partner"]).default("marriage"),
  wedding_text: dateText,
  wedding_place: optionalText,
});

export type RelativeInput = z.infer<typeof relativeSchema>;

/** Prepojenie s osobou, ktorá už v rodokmeni je (bez mena a dátumov – tie už má). */
export const linkSchema = relativeSchema
  .pick({ relation: true, other_parent: true, kind: true, wedding_text: true, wedding_place: true })
  .extend({ existing: z.coerce.number({ error: "Vyberte osobu." }).int().positive("Vyberte osobu.") });

/** Údaje fotky, videa alebo dokumentu; pri úprave sa overia len polia, ktoré formulár poslal. */
export const mediaSchema = z.object({
  title: z.string().trim().min(1, "Názov nesmie byť prázdny.").max(300, "Názov je príliš dlhý (najviac 300 znakov).").optional(),
  folder: optionalText,
  year: z
    .string()
    .trim()
    .transform((value) => (value === "" ? null : Number(value)))
    .refine((value) => value === null || (Number.isInteger(value) && value >= 1500 && value <= 2100), "Rok nevyzerá správne.")
    .optional(),
  place: optionalText,
  source: optionalText,
  doc_type: z
    .enum(["birth", "marriage", "death", "letter", "other", ""])
    .transform((value) => (value === "" ? null : value))
    .optional(),
  transcript: z.string().trim().max(20000, "Prepis je príliš dlhý.").transform((value) => (value === "" ? null : value)).optional(),
});

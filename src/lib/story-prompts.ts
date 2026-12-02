import type { Gender } from "./family";

/** Nápady, o čom písať príbeh osoby (prázdny stav na profile aj úvod editora). */
export function storyPrompts(gender: Gender | null) {
  const female = gender === "Ž";
  return [
    `kde ${female ? "vyrastala" : "vyrastal"}`,
    `čím sa ${female ? "živila" : "živil"}`,
    `akú ${female ? "mala" : "mal"} povahu`,
    "na čo si spomíname",
  ];
}

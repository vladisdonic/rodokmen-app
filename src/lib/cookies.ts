/** Kto sa pozerá – id osoby (legacy_id), uložené v tomto prehliadači na rok. Nie je to prihlásenie. */
export const VIEWER_COOKIE = "rodokmen_ja";
export const VIEWER_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

/** Intro súhvezdia už bolo videné (v tomto prehliadači). Zdieľané so serverom, preto nie v „use client“ module. */
export const INTRO_COOKIE = "rodokmen_intro";

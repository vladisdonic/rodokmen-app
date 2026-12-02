/** Farby súhvezdia pre SVG atribúty (rovnaké hodnoty ako @theme v globals.css). */
export const C = {
  night: "#0B1020",
  panel: "#121A2E",
  raised: "#1A2440",
  edge: "#1E2843",
  edge2: "#26304D",
  edge3: "#3A4670",
  ink: "#F2EAD8",
  ink2: "#C9CEE4",
  ink3: "#A9B1CF",
  portrait: "#E8DCC2",
  accent: "#E8B04B",
  parent: "#9DA9E8",
  spouse: "#F0C987",
  child: "#6FD3B5",
} as const;

export const SERIF = "var(--font-instrument-serif), Georgia, serif";
export const SANS = "var(--font-inter), system-ui, sans-serif";

/** Ease-out pre UI aj kameru. */
export const EASE_OUT = [0.22, 1, 0.36, 1] as const;
export const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;

/** Chyba so správou pre používateľa (ostatné chyby sa logujú a ukážu všeobecne). */
export class UserError extends Error {
  /** Strojový kód, podľa ktorého formulár ponúkne ďalší krok (napr. „needs-parent“). */
  constructor(
    message: string,
    readonly code?: string,
  ) {
    super(message);
  }
}

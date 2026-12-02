/** Setup limits, shared by the form and the server check. Lines hold at most 99 (ADR 0004). */
export const MAX_LINES = 30;
export const MAX_UMBRELLAS_PER_LINE = 99;
export const MAX_SUNBEDS = 6;
export const MAX_AREAS = 10;
/** Walkways in one beach space (ADR 0034). */
export const MAX_WALKWAYS = 10;
/** Umbrellas (spots) in one booking. */
export const MAX_SPOTS_PER_BOOKING = 20;
/** Deckchairs a booking may ask for, per umbrella in it (ADR 0020). */
export const MAX_DECKCHAIRS_PER_UMBRELLA = 2;
/** Sunbeds or deckchairs the venue may record as stock (ADR 0021; the database checks it too). */
export const MAX_STOCK = 9999;

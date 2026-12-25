/** Made once: each of these holds memory that isn't given back for a long time, and a new one per row used gigabytes. */
const ALBERTA = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Edmonton", year: "numeric", month: "2-digit", day: "2-digit" });

/** The day it was in Alberta at a moment, as "2026-12-23". */
export const albertaDay = (at: Date): string => ALBERTA.format(at);

/**
 * Today's date in Alberta. Routes open and shut on Alberta dates, so a server or a visitor in
 * another time zone must not change the answer. CIVIC_TODAY fixes it for the tests.
 */
export const today = (): string => process.env.CIVIC_TODAY ?? albertaDay(new Date());

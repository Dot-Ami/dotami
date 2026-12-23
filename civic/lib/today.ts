/**
 * Today's date in Alberta, as "2026-12-23". Routes open and shut on Alberta dates, so a server or
 * a visitor in another time zone must not change the answer. CIVIC_TODAY fixes it for the tests.
 */
export function today(): string {
  return process.env.CIVIC_TODAY ?? new Intl.DateTimeFormat("en-CA", { timeZone: "America/Edmonton", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

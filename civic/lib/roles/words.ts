import { formatDate } from "../dates.ts";
import type { Office } from "./queries.ts";

/** "2019-05-21" → "21 May 2019", "2024-10" → "October 2024", "2015" → "2015". Only as exact as the source. */
export const partDate = (date: string) => (date.length === 10 ? formatDate(date) : date.length === 7 ? formatDate(`${date}-01`).replace(/^1 /, "") : date);

/** Said for a day the list of ministers can't speak for, so an empty answer isn't put down to a renamed department. */
export const ministersCover = (until: string) => `Our list of ministers covers April 2014 to ${formatDate(until)}, so it can't answer for that day.`;

/** When an office was held, saying what each date is and which one is missing. */
export function when(o: Pick<Office, "start" | "startIs" | "end" | "endIs" | "source">): string {
  const read = formatDate(o.source.readOn);
  if (o.endIs === "ended") return `${partDate(o.start!)} to ${partDate(o.end!)}`;
  if (o.endIs === "current") return `Since ${partDate(o.start!)}, and still listed on ${read}`;
  return o.startIs === "elected" ? `Elected in ${partDate(o.start!)}. The source gives no end date` : `Listed on ${read}. The source gives no dates`;
}

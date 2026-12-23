/**
 * Places where a government file is wrong in a way we can see but can't repair. The published
 * figure stays on screen with the warning beside it, and is left out of an organisation's total.
 *
 * Repeated rows alone aren't a fault: Alberta Health Services is paid in equal instalments just
 * under $100 million, sometimes several on one day, and its totals only make sense with all of them.
 */
export interface KnownIssue {
  ministry: string;
  year: number;
  /** Which way the published figure is off, for the label beside a year. */
  reads: "too high" | "too low";
  /** True when the year's rows can't be trusted one by one, so organisations' totals leave them out. */
  leftOut: boolean;
  text: string;
}

export const KNOWN_ISSUES: KnownIssue[] = [
  {
    ministry: "Education",
    year: 2018,
    reads: "too high",
    leftOut: true,
    text: "The province's file for 2018-19 shows about twice the Education money of the years on either side. It repeats many payments: one of $42.8 million appears nine times on the same day. Figures here are as published and read too high.",
  },
  {
    ministry: "Education",
    year: 2020,
    reads: "too low",
    leftOut: false,
    text: "The province's file for 2020-21 takes $1.53 billion back from the Alberta School Foundation Fund in two rows (161297 and 161298). The fund passes money to school boards, so this looks like an accounting correction, not money returned by schools. What boards were paid is still listed; the year's Education total reads too low.",
  },
];

export const issuesFor = ({ ministry, year }: { ministry?: string; year?: number }) => KNOWN_ISSUES.filter((k) => (ministry === undefined || k.ministry === ministry) && (year === undefined || k.year === year));

/** " (reads too high)" beside a year whose published figure is off, or nothing. */
export function issueLabel(where: { ministry?: string; year?: number }): string {
  const found = issuesFor(where)[0];
  return found ? ` (reads ${found.reads})` : "";
}

/** SQL that is true for grant rows an organisation's total may use. The values are ours, never a visitor's. */
export const SOUND_GRANTS = KNOWN_ISSUES.filter((k) => k.leftOut).map((k) => `NOT (ministry = '${k.ministry}' AND year = ${k.year})`).join(" AND ");

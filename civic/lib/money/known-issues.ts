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
  text: string;
}

export const KNOWN_ISSUES: KnownIssue[] = [
  {
    ministry: "Education",
    year: 2018,
    text: "The province's file for 2018-19 shows about twice the Education money of the years on either side. It repeats many payments: one of $42.8 million appears nine times on the same day. Figures here are as published and read too high.",
  },
];

export const issuesFor = ({ ministry, year }: { ministry?: string; year?: number }) => KNOWN_ISSUES.filter((k) => (ministry === undefined || k.ministry === ministry) && (year === undefined || k.year === year));

/** SQL that is true for grant rows no known issue touches. The values are ours, never a visitor's. */
export const SOUND_GRANTS = KNOWN_ISSUES.map((k) => `NOT (ministry = '${k.ministry}' AND year = ${k.year})`).join(" AND ");

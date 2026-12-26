import type { Card } from "./model.ts";

/**
 * What the public records on this computer say about an organisation, cut down to a few dated lines
 * to keep on its card. The lines are copied, not linked live, so a file for police says what was read
 * and when. It is only for organisations: there is no way to ask about a person.
 */
export interface OrgAnswer {
  name: string;
  slug: string;
  grants_cents: number;
  sole_cents: number;
  paid_cents: number;
  federal_cents: number;
  sole_count: number;
  first_year: number | null;
  last_year: number | null;
  leads: { id: string; question: string }[];
  corporations: { name: string; number: string; since: string | null; says: string; byName: boolean; kind: string }[];
  charities: { bn: string; name: string }[];
}

export function factsOf(org: OrgAnswer, dollars: (cents: number) => string): string[] {
  const facts = [
    org.grants_cents > 0 ? `Alberta grants: ${dollars(org.grants_cents)}.` : "",
    org.paid_cents > 0 ? `Paid by Alberta departments as a supplier: ${dollars(org.paid_cents)}.` : "",
    org.sole_count > 0 ? `Alberta contracts without competition: ${org.sole_count}, worth ${dollars(org.sole_cents)}. This overlaps with what departments paid it.` : "",
    org.federal_cents > 0 ? `Federal contracts billed from Alberta: ${dollars(org.federal_cents)}.` : "",
    ...org.corporations.slice(0, 2).map((c) => `Federal register: ${c.name}, number ${c.number}${c.since ? `, dated ${c.since}` : ""}. Today: ${c.says}.${c.byName ? " Matched by name, which isn’t proof." : ""}`),
    ...org.charities.slice(0, 2).map((c) => `Registered charity ${c.bn}.`),
    ...org.leads.slice(0, 3).map((l) => `A question for the department that paid it, not a finding: ${l.question}`),
  ].filter(Boolean);
  return facts.length > 0 ? facts : ["It is in the records, with no money that adds up to more than nothing."];
}

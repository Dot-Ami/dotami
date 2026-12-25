import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Bars } from "@/components/bars";
import { OpinionBox } from "@/components/opinion-box";
import { Caution } from "@/components/caution";
import { NotBuilt, RecordsNote } from "@/components/records-note";
import { type Asked, first } from "@/lib/asked";
import { issuesFor } from "@/lib/money/known-issues";
import { grantParts, isBuilt, programs, topRecipients, yearLabel, years } from "@/lib/money/queries";
import { dollars } from "@/lib/money/rules";
import { mlaLetter } from "@/lib/say/letters";

type Search = Promise<Asked>;

export async function generateMetadata({ searchParams }: { searchParams: Search }): Promise<Metadata> {
  return { title: first((await searchParams).name) ?? "Ministry" };
}

const NOTE = { organisations: "", unnamed: " (nobody named)", people: " (people, not named)", unsure: " (names we couldn't place)", small: " (small payments)" };

export default async function MinistryPage({ searchParams }: { searchParams: Search }) {
  if (!isBuilt()) return <NotBuilt />;
  const params = await searchParams;
  const [name = "", asked] = [first(params.name), first(params.year)];
  const year = years().includes(Number(asked)) ? Number(asked) : years()[1];
  const { list, others } = programs(name, year);
  if (list.length === 0) notFound();
  // Its own sum, not a sum of the rows shown: the list below is cut short.
  const { all: total, inside } = grantParts(year, name);
  return (
    <div className="space-y-8">
      <RecordsNote />
      <header>
        <p>
          <Link href={`/money?year=${year}`}>All ministries, {yearLabel(year)}</Link>
        </p>
        <h1 className="text-2xl font-semibold">{name}</h1>
        <p className="text-lg">
          {dollars(total.cents)} in grants in {yearLabel(year)}
        </p>
      </header>
      <Caution issues={issuesFor({ ministry: name, year })} />
      <OpinionBox id={`ministry:${name}:${year}`} subject={`${name}'s grants`} letter={mlaLetter({ subject: `${name}'s grants in ${yearLabel(year)}`, amount: dollars(total.cents), detail: `The largest program was ${list[0].program}, at ${dollars(list[0].cents)}.` })} />
      <section>
        <h2 className="text-xl font-semibold">Programs</h2>
        <Bars caption="What the money was for, in the government's own program names." unit="Dollars" bars={[
            ...list.map((p) => ({ label: p.program + NOTE[p.kind], value: p.cents, gap: p.kind === "unnamed" ? Math.max(0, p.cents) : 0, shown: dollars(p.cents) })),
            ...(others.count ? [{ label: `All other programs and corrections (${others.count})`, value: others.cents, shown: dollars(others.cents) }] : []),
          ]}
        />
        <p className="mt-2 text-sm text-muted">A minus sign means money came back or was corrected. The province calls these credit adjustments.</p>
        {inside.cents > 0 && <p className="mt-1 text-sm text-muted">{dollars(inside.cents)} of this moved inside the provincial government, such as to one of its own funds. It may be counted again when the fund pays it out.</p>}
      </section>
      <section>
        <h2 className="text-xl font-semibold">Who got the most</h2>
        <Bars caption="" unit="Dollars" bars={topRecipients({ year, ministry: name, limit: 25 }).map((o) => ({ label: o.name, value: o.cents, shown: dollars(o.cents), href: o.slug ? `/org/${o.slug}` : undefined }))} />
      </section>
    </div>
  );
}

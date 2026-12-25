import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Bars } from "@/components/bars";
import { FederalBodies } from "@/components/federal-bodies";
import { NotBuilt, RecordsNote } from "@/components/records-note";
import { charity, type Charity, type GiftLine } from "@/lib/charities/queries";
import { ANY_PROVINCE, BY_NAME_ONLY, IN_THOUSANDS, LEFT_BLANK, SAID_SO, TOO_HIGH, WHY_THEY_DIFFER, YES_NO_AMOUNT } from "@/lib/charities/words";
import { formatDate } from "@/lib/dates";
import { isBuilt } from "@/lib/money/queries";
import { dollars } from "@/lib/money/rules";

type Params = { params: Promise<{ bn: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  return { title: charity(decodeURIComponent((await params).bn))?.name ?? "Charity" };
}

export default async function CharityPage({ params }: Params) {
  if (!isBuilt()) return <NotBuilt />;
  const c = charity(decodeURIComponent((await params).bn));
  if (!c) notFound();
  const last = c.returns[0];
  return (
    <div className="space-y-8">
      <RecordsNote>{SAID_SO}</RecordsNote>
      <header>
        <h1 className="text-2xl font-semibold">{c.name}</h1>
        <p className="text-muted">{[c.kind, c.does, [c.city, c.province].filter(Boolean).join(", "), `Charity number ${c.bn}`].filter(Boolean).join(" · ")}</p>
        {c.legal && <p className="text-sm">Registered under {c.legal}.</p>}
        <p className="mt-1 text-sm">
          In the yearly files from {c.first_year} to {c.last_year}. Being on them means it filed a return, not that it is still registered today: check the <a href="https://www.canada.ca/en/revenue-agency/services/charities-giving/list-charities/list-charities-other-qualified-donees.html">agency&rsquo;s live list</a>.
        </p>
      </header>

      {last && (
        <>
          <section>
            <h2 className="text-xl font-semibold">Its year to {formatDate(last.ended)}</h2>
            <div className="mt-2 grid gap-8 lg:grid-cols-2">
              <Bars caption={last.revenue === null ? "It left the total it took in blank" : `Took in ${dollars(last.revenue)}`} unit="Dollars" bars={income(last)} />
              <div className="space-y-2">
                <Bars
                  caption={last.spent === null ? "It left the total it paid out blank" : `Paid out ${dollars(last.spent)}`}
                  unit="Dollars"
                  bars={[
                    { label: "Its own charitable work", value: last.programs },
                    { label: "Gifts to other charities", value: last.gifts },
                    { label: "Grants to groups that aren’t registered charities", value: last.grants },
                    { label: "Management", value: last.management },
                    { label: "Raising money", value: last.fundraising },
                    { label: "“Other”, on the form", value: last.otherSpending },
                    { label: "Not put under a heading", value: last.spent === null ? 0 : last.spent - last.programs - last.gifts - last.grants - last.management - last.fundraising - last.otherSpending },
                  ].filter((b) => b.value > 0).map((b) => ({ ...b, shown: dollars(b.value) }))}
                />
                <p className="text-sm">
                  {last.pay > 0 && `${dollars(last.pay)} went on pay and benefits. `}
                  {last.assets === null ? "It left the total it owned blank" : `It owned ${dollars(last.assets)} at the end of the year`}
                  {last.debts === null ? " and gave no total for what it owed." : ` and owed ${dollars(last.debts)}.`}
                </p>
                {last.government === null && <p className="text-sm">It said it got money from governments, but gave no amount.</p>}
                {last.inThousands && <p className="text-sm">{IN_THOUSANDS}</p>}
                {last.tooHigh && <p className="text-sm">{TOO_HIGH[last.tooHigh]}</p>}
              </div>
            </div>
          </section>

          <section>
            <h2 className="text-xl font-semibold">Year by year</h2>
            {/* On a phone the governments' columns move under the year, so no amount is cut off. */}
            <div className="sm:overflow-x-auto">
              <table className="w-full text-sm sm:min-w-xl">
                <thead>
                  <tr className="border-b border-line text-right">
                    <th className="py-2 pr-3 text-left">Year to</th>
                    <th className="py-2 pr-3">Took in</th>
                    <th className="py-2 pr-3 max-sm:hidden">From provinces and territories</th>
                    <th className="py-2 pr-3 max-sm:hidden">From other governments</th>
                    <th className="py-2 pr-3">Paid out</th>
                    <th className="py-2 max-sm:hidden">Owned</th>
                  </tr>
                </thead>
                <tbody>
                  {c.returns.map((r) => (
                    <tr key={r.ended} className="border-b border-line/60 text-right align-top tabular-nums">
                      <td className="py-1.5 pr-3 text-left">
                        <span className="whitespace-nowrap">{r.ended}</span>
                        <span className="block text-muted sm:hidden">
                          {r.government === null ? "money from governments, but no amount given" : `${dollars(r.government)} from governments`}, owned {total(r.assets)}
                        </span>
                        {(r.inThousands || r.tooHigh) && <span className="block">See the note below</span>}
                      </td>
                      <td className="py-1.5 pr-3">{total(r.revenue)}</td>
                      <td className="py-1.5 pr-3 max-sm:hidden">{r.provincial === null ? (r.government === null ? "" : "Not split") : dollars(r.provincial)}</td>
                      <td className="py-1.5 pr-3 max-sm:hidden">{r.government === null ? YES_NO_AMOUNT : r.provincial === null ? `${dollars(r.government)} from all together` : dollars(r.government - r.provincial)}</td>
                      <td className="py-1.5 pr-3">{total(r.spent)}</td>
                      <td className="py-1.5 max-sm:hidden">{total(r.assets)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {c.returns.some((r) => r.inThousands) && (
              <p className="mt-1 text-sm">
                Years to {c.returns.filter((r) => r.inThousands).map((r) => r.ended).join(", ")}: {IN_THOUSANDS}
              </p>
            )}
            {c.returns.filter((r) => r.tooHigh).map((r) => (
              <p key={r.ended} className="mt-1 text-sm">
                Year to {r.ended}: {TOO_HIGH[r.tooHigh!]}
              </p>
            ))}
          </section>
        </>
      )}
      {!c.whole && <p>It isn&rsquo;t an Alberta charity, so only its gifts to and from Alberta charities are here.</p>}

      {c.organisation && (
        <section className="rounded border border-line bg-card p-4">
          <h2 className="text-lg font-semibold">In Alberta&rsquo;s own payment records</h2>
          <p className="mt-1">
            <Link href={`/org/${c.organisation.slug}`}>{c.organisation.name}</Link>
            {c.organisation.grants_cents > 0 && `: ${dollars(c.organisation.grants_cents)} in grants since 2014`}
          </p>
          <p className="mt-1 text-sm text-muted">
            {BY_NAME_ONLY} {c.province !== "AB" && ANY_PROVINCE} {WHY_THEY_DIFFER}
          </p>
        </section>
      )}

      {c.corporations.length > 0 && (
        <section>
          <h2 className="text-xl font-semibold">On the federal register of companies</h2>
          <p className="mb-1 text-sm text-muted">Joined by business number, so {c.corporations.length === 1 ? "this is the charity itself or a larger body it is part of" : "each is the charity itself, a larger body it is part of, or one it merged with"}.</p>
          <FederalBodies list={c.corporations} subject={c.name} />
        </section>
      )}

      <p>
        <Link href={`/further?charity=${c.bn}`}>Look further</Link>: court decisions, company records, offshore leaks, sanctions and its website.
      </p>

      <Gifts title="Who it gave to" none={c.gaveNothing} gifts={c.gave} charity={c}>
        {c.grants > 0 && <p>It also reported {dollars(c.grants)} in grants to groups that aren&rsquo;t registered charities. These files don&rsquo;t say who got them.</p>}
        {c.repeats > 0 && <p className="text-sm text-muted">Its lists hold {c.repeats.toLocaleString("en-CA")} gift{c.repeats === 1 ? "" : "s"} twice. Counted once each, they add up to what its return says it gave, so that is how they are counted here.</p>}
      </Gifts>
      <Gifts title="Which charities gave to it" none={c.gotNothing} gifts={c.got} charity={c}>
        {c.underAnotherNumber.length > 0 && (
          <p>
            {dollars(c.underAnotherNumber.reduce((sum, u) => sum + u.cents, 0))} more is on forms that name this charity but give another&rsquo;s number. It&rsquo;s listed under {c.underAnotherNumber.slice(0, 5).map((u, i) => <span key={u.bn}>{i > 0 && ", "}<Link href={`/charity/${u.bn}`}>{u.name}</Link></span>)}{c.underAnotherNumber.length > 5 && ` and ${c.underAnotherNumber.length - 5} more`}.
          </p>
        )}
      </Gifts>
    </div>
  );
}

const total = (value: number | null) => (value === null ? LEFT_BLANK : dollars(value));

function income(r: Charity["returns"][number]) {
  const rest = r.revenue === null ? 0 : r.revenue - (r.government ?? 0) - r.charities - r.receipted;
  return [
    ...(r.provincial === null ? [{ label: "Governments, all together", value: r.government ?? 0 }] : [{ label: "Provinces and territories", value: r.provincial }, { label: "Federal government", value: r.federal! }, { label: "Towns, cities and regions", value: r.municipal! }]),
    { label: "Donations with a tax receipt", value: r.receipted },
    { label: "Other charities", value: r.charities },
    { label: "Everything else", value: rest },
  ].filter((b) => b.value !== 0).map((b) => ({ ...b, shown: dollars(b.value) }));
}

function Gifts({ title, none, gifts, charity, children }: { title: string; none: string | null; gifts: Charity["gave"]; charity: Charity; children?: React.ReactNode }) {
  const more = gifts.count - gifts.list.length;
  return (
    <section>
      <h2 className="text-xl font-semibold">{title}</h2>
      {gifts.count === 0 ? (
        <p>{none}</p>
      ) : (
        <>
          <p className="text-sm text-muted">
            {dollars(gifts.cents)} since {charity.first_year}, as the giver reported it.
            {more > 0 && ` The ${(gifts.list.length - gifts.leftOut).toLocaleString("en-CA")} largest are here, of ${gifts.count.toLocaleString("en-CA")}.`}
            {gifts.leftOut > 0 && ` ${gifts.leftOut === 1 ? "One amount doesn’t" : `${gifts.leftOut} amounts don’t`} fit the giver’s own return. ${gifts.leftOut === 1 ? "It’s" : "They’re"} at the end, and not in that figure.`}
          </p>
          <ul className="mt-2 divide-y divide-line">
            {gifts.list.map((g, i) => (
              <li key={i} className="flex flex-wrap items-baseline justify-between gap-x-4 py-2">
                <span className="min-w-0 [overflow-wrap:anywhere]">
                  {g.bn ? <Link href={`/charity/${g.bn}`}>{g.name}</Link> : g.name}
                  <span className="block text-sm text-muted">{aboutGift(g, charity)}</span>
                </span>
                <span className="tabular-nums">{g.cents === 0 ? "No amount given" : dollars(g.cents)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      <div className="mt-2 space-y-1">{children}</div>
    </section>
  );
}

const aboutGift = (g: GiftLine, charity: Charity) =>
  [
    g.city,
    g.from === g.to ? g.from : `${g.from} to ${g.to}`,
    g.goods && "goods, not money",
    g.related && "related, by the giver’s own word",
    g.bn && charity.bothWays.includes(g.bn) && "money went both ways",
    g.byName && "matched by name: the number on the form was missing or wrong",
    g.numberNotFound && "its number isn’t in the charity files",
    g.ownNumber && "the form gives the giver’s own number here",
    g.formNames && `the form names ${g.formNames}, beside this charity’s number`,
    g.paidOut !== null && `doesn’t fit: the same return has the giver paying out ${dollars(g.paidOut)} in all`,
  ]
    .filter(Boolean)
    .join(" · ");

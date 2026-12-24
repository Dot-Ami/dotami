import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Bars } from "@/components/bars";
import { MoneyTabs } from "@/components/money-tabs";
import { NotBuilt, RecordsNote } from "@/components/records-note";
import { isBuilt, paidByDepartment, paidParts, paidYears, topSuppliers, yearLabel } from "@/lib/money/queries";
import { dollars } from "@/lib/money/rules";

export const metadata: Metadata = { title: "Suppliers Alberta paid" };

export default async function PaidPage({ searchParams }: { searchParams: Promise<{ year?: string; department?: string; public?: string }> }) {
  const all = paidYears();
  if (!isBuilt() || all.length === 0) return <NotBuilt />;
  const asked = await searchParams;
  // The newest year is part done, so a finished one comes first.
  const year = all.includes(Number(asked.year)) ? Number(asked.year) : (all[1] ?? all[0]);
  const departments = paidByDepartment(year);
  const department = asked.department;
  if (department && !departments.some((d) => d.buyer === department)) notFound();
  const withPublic = asked.public === "1";
  const parts = paidParts(year, department);
  const link = (extra: Record<string, string>) => `/money/paid?${new URLSearchParams({ year: String(year), ...(department ? { department } : {}), ...extra })}`;
  return (
    <div className="space-y-10">
      <RecordsNote>These are payments to suppliers: services, supplies, buildings and equipment, whether or not there was a competition. Grants, pay and what health bodies and schools buy are not here.</RecordsNote>
      <MoneyTabs here="paid" />
      <header>
        {department && (
          <p>
            <Link href={`/money/paid?year=${year}`}>All departments, {yearLabel(year)}</Link>
          </p>
        )}
        <h1 className="text-2xl font-semibold">
          Suppliers {department ?? "Alberta’s departments"} paid, {yearLabel(year)}
        </h1>
        <p className="mt-2 text-3xl font-semibold tabular-nums">
          {dollars(parts.all)}
          {year === all[0] && <span className="ml-2 text-base font-normal text-muted">so far: this year isn&rsquo;t over</span>}
        </p>
        <form className="mt-4 flex items-end gap-2">
          {department && <input type="hidden" name="department" value={department} />}
          {withPublic && <input type="hidden" name="public" value="1" />}
          <label className="text-sm">
            Year (April to March)
            <select name="year" defaultValue={year} className="mt-1 block rounded border border-line bg-card p-2">
              {(department ? paidYears(department) : all).map((y) => (
                <option key={y} value={y}>
                  {yearLabel(y)}
                </option>
              ))}
            </select>
          </label>
          <button className="rounded border border-line bg-card px-3 py-2">Show</button>
        </form>
      </header>

      <section>
        <h2 className="text-xl font-semibold">Paid the most{withPublic ? "" : ", leaving out public bodies"}</h2>
        <p className="text-sm text-muted">
          Size alone says nothing about whether it was well spent. A road builder or a computer supplier will always be near the top.{" "}
          <Link href={link(withPublic ? {} : { public: "1" })}>{withPublic ? "Leave public bodies out" : "Include public bodies"}</Link>
        </p>
        <Bars caption="" unit="Dollars" bars={topSuppliers({ year, buyer: department, publicBodies: withPublic, limit: 30 }).map((o) => ({ label: o.name, value: o.cents, shown: dollars(o.cents), href: o.slug ? `/org/${o.slug}` : undefined }))} />
      </section>

      {!department && (
        <section>
          <h2 className="text-xl font-semibold">By department</h2>
          <Bars caption="Pick one to see who it paid." unit="Dollars" bars={departments.map((d) => ({ label: d.buyer, value: d.cents, shown: dollars(d.cents), href: `/money/paid?${new URLSearchParams({ year: String(year), department: d.buyer })}` }))} />
        </section>
      )}

      <section>
        <h2 className="text-xl font-semibold">What the list names</h2>
        <Bars
          caption=""
          unit="Dollars"
          bars={[
            { label: "Organisations", value: parts.organisations + parts.small, shown: dollars(parts.organisations + parts.small) },
            { label: "Nobody named: programs, and suppliers paid less than $10,000", value: parts.pooled, gap: parts.pooled, shown: dollars(parts.pooled) },
            { label: "People, or names we couldn't tell from a person's (not shown)", value: parts.people, shown: dollars(parts.people) },
            { label: "Paid $100,000 or more under a name we couldn't place", value: parts.unsure, shown: dollars(parts.unsure) },
          ]}
        />
        <p className="mt-3 max-w-3xl text-sm">
          Most of the hatched money sits under a program&rsquo;s name, such as foster care or disability support, not under who was paid. The province doesn&rsquo;t say what each payment was for either. To find out, <Link href="/say#access-request">ask for the invoices</Link>. If a supplier signed its payments over to a bank or a lawyer, the list shows the bank or the lawyer. “In trust” after a law firm&rsquo;s name means it was holding the money for someone else, such as the seller of land.
        </p>
      </section>
    </div>
  );
}

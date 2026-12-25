import type { Metadata } from "next";
import Link from "next/link";

import { Cites } from "@/components/cite";
import { formatDate } from "@/lib/dates";
import { COMPLAINTS_SOURCE, CRIME_STOPPERS, HOW_TO_REPORT, LAST_CHECKED, LOOKED_FOR, OFFICES, URGENT } from "@/lib/say/report";
import { CHECKED_ON } from "@/lib/say/routes";

export const metadata: Metadata = { title: "Report wrongdoing" };

export default function ReportPage() {
  return (
    <div className="space-y-10">
      <header className="max-w-3xl">
        <h1 className="text-2xl font-semibold">Report wrongdoing</h1>
        <p className="mt-2">
          If you know about a crime, the people below can get warrants, protect witnesses and lay charges. A website can&rsquo;t. This site keeps nothing about your visit. Your browser still keeps a history, so use a device nobody else checks.
        </p>
      </header>

      <section aria-labelledby="urgent" className="rounded border-2 border-warn bg-warn-bg p-4">
        <h2 id="urgent" className="text-xl font-semibold">
          A child, someone being exploited, or anyone in danger
        </h2>
        <ul className="mt-3 space-y-3">
          {URGENT.map((u) => (
            <li key={u.name}>
              <strong>{u.when}:</strong> {u.name}
              {u.phone && (
                <>
                  {" "}
                  <a className="whitespace-nowrap font-semibold" href={`tel:${u.phone}`}>
                    {u.phone}
                  </a>
                </>
              )}
              {u.url && (
                <>
                  {" "}
                  <a href={u.url}>Report online</a>
                </>
              )}
              {u.note && <span className="block text-sm">{u.note}</span>}
              <Cites items={u.citations} />
            </li>
          ))}
        </ul>
      </section>

      <section className="max-w-3xl rounded border border-open bg-open-bg p-4">
        <h2 className="font-semibold">About Crime Stoppers</h2>
        <p className="mt-1">{CRIME_STOPPERS.text}</p>
        <div className="mt-2">
          <Cites items={CRIME_STOPPERS.citations} />
        </div>
      </section>

      <section className="max-w-3xl">
        <h2 className="text-xl font-semibold">Someone the police or a family are looking for</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          {LOOKED_FOR.rules.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
        <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
          {LOOKED_FOR.links.map((l) => (
            <a key={l.url} href={l.url}>
              {l.label}
            </a>
          ))}
        </p>
        <p className="mt-2">{LOOKED_FOR.note}</p>
        <div className="mt-2">
          <Cites items={LOOKED_FOR.citations} />
        </div>
      </section>

      <section className="max-w-3xl">
        <h2 className="text-xl font-semibold">How to report so it can be used</h2>
        <ul className="mt-2 list-disc space-y-2 pl-5">
          {HOW_TO_REPORT.map((h) => (
            <li key={h}>{h}</li>
          ))}
        </ul>
        <div className="mt-2">
          <Cites items={[COMPLAINTS_SOURCE]} />
        </div>
      </section>

      <section>
        <h2 className="text-xl font-semibold">Money, power, business and false papers</h2>
        <p className="text-sm text-muted">Pages read or searched between {formatDate(CHECKED_ON)} and {formatDate(LAST_CHECKED)}. Check the number before you call.</p>
        <p className="mt-1">
          An unexplained spending pattern, not a crime? <Link href="/say#suggest-audit">Suggest an audit to the Auditor General</Link>.
        </p>
        <div className="mt-3 grid gap-4 md:grid-cols-2">
          {OFFICES.map((o) => (
            <article key={o.id} className="rounded border border-line bg-card p-4">
              <h3 className="font-semibold">{o.name}</h3>
              <p className="mt-1">{o.handles}</p>
              <dl className="mt-2 space-y-1 text-sm">
                <div>
                  <dt className="inline font-semibold">Can you stay anonymous? </dt>
                  <dd className="inline">{o.anonymous}</dd>
                </div>
                <div>
                  <dt className="inline font-semibold">Bring: </dt>
                  <dd className="inline">{o.bring}</dd>
                </div>
              </dl>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
                {o.notes.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
              <p className="mt-2 flex flex-wrap gap-x-4 text-sm">
                {o.contact.map((c) => (
                  <a key={c.label} href={c.url}>
                    {c.label}
                  </a>
                ))}
              </p>
              <div className="mt-2">
                <Cites items={o.citations} />
              </div>
            </article>
          ))}
        </div>
      </section>

      <p className="max-w-3xl">
        Have a question about spending, not evidence of a crime? <Link href="/questions">Start with the records</Link>. Someone using your name? <Link href="/check-yourself#identity">Stop it here</Link>.
      </p>
    </div>
  );
}

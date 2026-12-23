import type { Metadata } from "next";
import Link from "next/link";

import { Cites } from "@/components/cite";
import { MlaFinder } from "@/components/mla-finder";
import { OpenTarget } from "@/components/open-target";
import { formatDate } from "@/lib/dates";
import { mlas } from "@/lib/money/queries";
import { WHO_DECIDES } from "@/lib/say/learn";
import { CHECKED_ON, ROUTES, STEPS, availability, needsRecheck, type Route } from "@/lib/say/routes";
import { today } from "@/lib/today";

export const metadata: Metadata = { title: "Have your say" };

export default function SayPage() {
  const now = today();
  const stale = needsRecheck(now);
  const open = ROUTES.filter((r) => availability(r, now).state === "open").length;
  return (
    <div className="space-y-10">
      <OpenTarget />
      <header className="max-w-3xl">
        <h1 className="text-2xl font-semibold">Have your say</h1>
        <p className="mt-2">
          {ROUTES.length} ways to change what Alberta spends and decides, from five minutes to running for office. {open} are open today, {formatDate(now)}.
        </p>
        <p className={`mt-2 text-sm ${stale ? "text-warn" : "text-muted"}`}>
          {stale ? `These rules were last read on ${formatDate(CHECKED_ON)}. They change often, so open the official page before you rely on one.` : `Rules read from the official pages on ${formatDate(CHECKED_ON)}.`} Not legal advice.
        </p>
      </header>

      <section>
        <h2 className="text-xl font-semibold">First: who actually decides?</h2>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full min-w-xl text-sm">
            <thead>
              <tr className="border-b border-line text-left">
                <th className="py-2 pr-3">If it&rsquo;s about</th>
                <th className="py-2 pr-3">It&rsquo;s decided by</th>
                <th className="py-2">So ask</th>
              </tr>
            </thead>
            <tbody>
              {WHO_DECIDES.map((w) => (
                <tr key={w.about} className="border-b border-line/60 align-top">
                  <td className="py-1.5 pr-3">{w.about}</td>
                  <td className="py-1.5 pr-3">{w.decides}</td>
                  <td className="py-1.5">{w.ask}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <MlaFinder list={mlas()} />

      {(Object.keys(STEPS) as Route["step"][]).map((step) => (
        <section key={step} aria-labelledby={`step-${step}`}>
          <h2 id={`step-${step}`} className="text-xl font-semibold">
            {STEPS[step].title}
          </h2>
          <p className="text-muted">{STEPS[step].line}</p>
          <div className="mt-3 space-y-3">
            {ROUTES.filter((r) => r.step === step).map((r) => (
              <RouteCard key={r.id} route={r} today={now} />
            ))}
          </div>
        </section>
      ))}

      <section className="max-w-3xl">
        <h2 className="text-xl font-semibold">Join people already on it</h2>
        <p className="mt-1">
          One person writing is a letter. Twenty people is a meeting. Look for a group that works on your subject, and before you join ask who funds it, who decides what it says, and how you leave. The lobbyist registry shows which
          organisations already talk to the government about it, on every side: <a href="https://albertalobbyistregistry.ca/">Alberta Lobbyist Registry</a>. We don&rsquo;t list or recommend groups.
        </p>
        <p className="mt-2">
          <Link href="/report">Is it a crime you want to report?</Link>
        </p>
      </section>
    </div>
  );
}

function RouteCard({ route, today: now }: { route: Route; today: string }) {
  const { state, line } = availability(route, now);
  const shut = state === "closed" || state === "ended";
  const badge = { open: "Open", closed: "Closed for now", ended: "Over", vote: route.nextVote ? `Next vote ${formatDate(route.nextVote)}` : "" }[state];
  return (
    <details id={route.id} className="rounded border border-line bg-card p-4" data-testid={`route-${route.id}`}>
      <summary className="cursor-pointer">
        <span className="font-semibold">{route.title}</span>{" "}
        <span className={`ml-1 rounded border px-1.5 text-sm ${shut ? "border-warn text-warn" : state === "vote" ? "border-line text-muted" : "border-act text-act"}`}>{badge}</span>
        <span className="mt-1 block text-sm">{route.can}</span>
      </summary>
      {line && <p className={`mt-3 text-sm ${shut ? "text-warn" : ""}`}>{line}</p>}
      <dl className="mt-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
        <Fact name="Who can" text={route.who} />
        <Fact name="Cost" text={route.costs} />
        <Fact name="Time" text={route.takes} />
      </dl>
      <h3 className="mt-3 font-semibold">How</h3>
      <ol className="list-decimal space-y-1 pl-5">
        {route.how.map((h) => (
          <li key={h}>{h}</li>
        ))}
      </ol>
      <h3 className="mt-3 font-semibold">What to know first</h3>
      <ul className="list-disc space-y-1 pl-5">
        {route.limits.map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
      <p className="mt-3 flex flex-wrap gap-x-4">
        {route.links.map((l) => (
          <a key={l.url} href={l.url}>
            {l.label}
          </a>
        ))}
      </p>
      <div className="mt-2">
        <Cites items={route.citations} />
      </div>
    </details>
  );
}

function Fact({ name, text }: { name: string; text: string }) {
  return (
    <div>
      <dt className="text-muted">{name}</dt>
      <dd>{text}</dd>
    </div>
  );
}

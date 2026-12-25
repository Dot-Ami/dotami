import Link from "next/link";

import { grantParts, isBuilt, quality, yearLabel, years } from "@/lib/money/queries";
import { dollars } from "@/lib/money/rules";
import { today } from "@/lib/today";
import { ROUTES, availability } from "@/lib/say/routes";

export default function Home() {
  const built = isBuilt();
  const year = years()[1];
  const total = year ? grantParts(year).all.cents : 0;
  const questions = Object.values(quality()?.leads ?? {}).reduce((sum, n) => sum + (n ?? 0), 0);
  const deadline = ROUTES.find((r) => r.window?.lastDay && availability(r, today()).state === "open");
  return (
    <div className="space-y-10">
      <header className="max-w-3xl">
        <h1 className="text-3xl font-semibold">It&rsquo;s your money. See where it goes, and have a say.</h1>
        <p className="mt-3 text-lg text-muted">
          Look up who Alberta&rsquo;s government pays and what for. Decide for yourself whether you like it. If you don&rsquo;t, here is who can change it and how to reach them.
        </p>
        <form action="/money/search" className="mt-5 flex flex-wrap gap-2" role="search">
          <label htmlFor="q" className="sr-only">
            Company, charity, town or school board
          </label>
          <input id="q" name="q" required minLength={2} placeholder="A company, charity, town or school board" className="min-w-0 flex-1 rounded border border-line bg-card px-3 py-2" />
          <button className="rounded bg-ink px-4 py-2 font-semibold text-paper">See what the records say</button>
        </form>
        {!built && (
          <p className="mt-2 text-sm text-open">
            The public records aren&rsquo;t on this computer yet. <Link href="/money">How to get them</Link>
          </p>
        )}
      </header>

      <div className="grid gap-4 md:grid-cols-3">
        <Door href="/money" title="Follow the money" line={built ? `${dollars(total)} in grants in ${yearLabel(year)}, by ministry, program and who got it.` : "Grants and contracts, by ministry, program and who got them."} />
        <Door href="/questions" title="Ask fair questions" line={built ? `${questions} patterns in the contract records that deserve an answer, with the ordinary reasons beside each.` : "Patterns in the contract records that deserve an answer, with the ordinary reasons beside each."} />
        <Door href="/say" title="Have your say" line="From writing one letter to getting a law passed, and which routes are open today." />
      </div>

      {deadline && (
        <p className="rounded border border-act bg-act-bg p-4">
          <strong>Open now:</strong> <Link href={`/say#${deadline.id}`}>{deadline.title}</Link>. It {deadline.can[0].toLowerCase() + deadline.can.slice(1)} {deadline.window!.why}
        </p>
      )}

      <section className="grid gap-6 md:grid-cols-3">
        <div>
          <h2 className="text-xl font-semibold">New to this?</h2>
          <p className="mt-1">
            <Link href="/learn">How a public dollar travels</Link>, from the budget vote to the company that gets paid, and where you can step in.
          </p>
        </div>
        <div>
          <h2 className="text-xl font-semibold">Know about a crime?</h2>
          <p className="mt-1">
            Take it to people with the power to investigate, not to the internet. <Link href="/report">Who to tell, and how to do it safely</Link>
          </p>
        </div>
        <div>
          <h2 className="text-xl font-semibold">What do they know about you?</h2>
          <p className="mt-1">
            <Link href="/check-yourself">Check yourself</Link>: see what others can find, take it down, and make companies tell you what they hold.
          </p>
        </div>
      </section>
    </div>
  );
}

function Door({ href, title, line }: { href: string; title: string; line: string }) {
  return (
    <Link href={href} className="block rounded border border-line bg-card p-4 text-ink no-underline hover:border-doc">
      <span className="text-xl font-semibold text-doc underline">{title}</span>
      <span className="mt-2 block text-ink">{line}</span>
    </Link>
  );
}

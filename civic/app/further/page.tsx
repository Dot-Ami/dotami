import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { NotBuilt, RecordsNote } from "@/components/records-note";
import { type Asked, first } from "@/lib/asked";
import { charity } from "@/lib/charities/queries";
import { lookFurther, sameNameOnLists, type SameName } from "@/lib/further/queries";
import { isBuilt, organisation } from "@/lib/money/queries";

export const metadata: Metadata = { title: "Look further" };

/** Where to look next for one organisation: a check on this computer, then pages a person opens. */
export default async function FurtherPage({ searchParams }: { searchParams: Promise<Asked> }) {
  if (!isBuilt()) return <NotBuilt />;
  const asked = await searchParams;
  const params = { org: first(asked.org), charity: first(asked.charity) };
  const org = params.org ? organisation(params.org) : null;
  // With both in the address, the organisation decides: a charity's website may not be its own.
  const listed = !params.org && params.charity ? charity(params.charity) : null;
  if ((params.org || params.charity) && !org && !listed) notFound();
  const { name, site, places, heldBack, federal } = lookFurther(org, listed);
  const lists = name ? sameNameOnLists(name) : null;
  return (
    <div className="max-w-3xl space-y-8">
      <RecordsNote>The check of Canada&rsquo;s lists is done on this computer. Everything below it is a link: nothing is sent until you open one.</RecordsNote>
      <header>
        <h1 className="text-2xl font-semibold">{name ? `Look further into ${name}` : "Look further into an organisation"}</h1>
        {name ? (
          <p className="mt-1">
            <Link href={org ? `/org/${org.slug}` : `/charity/${listed!.bn}`}>Back to its records</Link>
          </p>
        ) : (
          <p className="mt-1">
            These are the places a reporter checks. <Link href="/money">Find an organisation</Link> first and the links below fill in its name.
          </p>
        )}
      </header>

      {lists?.read.organisations === 0 && <p>Canada&rsquo;s sanctions and terrorist lists aren&rsquo;t on this computer, so the name wasn&rsquo;t checked against them. To get them, run <code>npm run data</code>.</p>}
      {lists && lists.read.organisations > 0 && (
        <section className="rounded border border-line bg-card p-4">
          <h2 className="text-lg font-semibold">Canada&rsquo;s sanctions and terrorist lists</h2>
          <p className="mt-1" data-testid="lists-answer">
            {lists.sameName.length === 0
              ? `None of the ${lists.read.organisations.toLocaleString("en-CA")} organisations on them has exactly this name.`
              : `${lists.sameName.length === 1 ? "One entry has" : `${lists.sameName.length} entries have`} this name. That doesn’t show it is the same body.`}
          </p>
          <Entries list={lists.sameName} />
          {lists.sameButForTheEnding.length > 0 && (
            <>
              <p className="mt-1">These differ only by an ending such as &ldquo;Ltd.&rdquo;, which can mean two separate companies:</p>
              <Entries list={lists.sameButForTheEnding} />
            </>
          )}
          {lists.notChecked.length > 0 && <p className="mt-1">Not checked, because the file isn&rsquo;t on this computer: {lists.notChecked.join(", ")}.</p>}
          <p className="mt-1 text-sm text-muted">{lists.caution}</p>
        </section>
      )}

      {heldBack && <p>The name may be a person&rsquo;s, so it isn&rsquo;t filled into any search below. You would have to type it yourself.</p>}
      {places.map((group) => (
        <section key={group.id}>
          <h2 className="text-xl font-semibold">{group.title}</h2>
          {group.id === "website" && site && (
            <p className="mt-1">
              It gave the tax agency this address: <strong>{site}</strong>. <a href={`https://web.archive.org/web/*/${site}`}>See its old copies</a>
            </p>
          )}
          {group.id === "company" && federal.length > 0 && (
            <p className="mt-1">
              {federal[0].byName ? "A body in the federal register's files has this name" : org ? "The charity with this name is in the federal register's files, by its business number" : "It, or a larger body it is part of, is in the federal register's files, by its business number"}. Today: {federal[0].says}. {federal[0].byName && "A name isn’t proof, so it may be another one."} {federal[0].dates} See <a href={federal[0].page}>its official page, number {federal[0].number}</a>
              {federal.length > 1 && ` (${federal.length} in all, on ${org ? "its records page" : "its charity page"})`}.
            </p>
          )}
          <ul className="mt-1 divide-y divide-line">
            {group.places.map((p) => (
              <li key={p.title} className="py-3">
                <a href={p.url} className="font-semibold">
                  {p.title}
                </a>
                {p.filled && <span className="text-sm text-muted"> · opens with the name filled in</span>}
                <span className="block">{p.answers}</span>
                <span className="block text-sm text-muted">{p.careful}</span>
                {p.cost && <span className="block text-sm">Costs {p.cost}.</span>}
              </li>
            ))}
          </ul>
        </section>
      ))}

      <section className="rounded border border-line bg-card p-4">
        <h2 className="text-lg font-semibold">What isn&rsquo;t here</h2>
        <p className="mt-1">
          Tools that find a person by face, username, email, phone number or stolen data. They work the same on a neighbour who did nothing wrong, or someone hiding from an abuser. To see what they would find about you, <Link href="/check-yourself">check yourself</Link>. If you have evidence of a crime, <Link href="/report">take it to someone who can act on it</Link>.
        </p>
      </section>
    </div>
  );
}

function Entries({ list }: { list: SameName[] }) {
  return list.length === 0 ? null : (
    <ul className="mt-1 list-disc pl-5">
      {list.map((s, i) => (
        <li key={i}>
          {s.name}
          {s.listedAs && `, another name for ${s.listedAs}`} · <a href={s.page}>{s.list}</a>
        </li>
      ))}
    </ul>
  );
}

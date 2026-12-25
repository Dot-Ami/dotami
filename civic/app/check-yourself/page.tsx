import { Fragment } from "react";
import type { Metadata } from "next";
import Link from "next/link";

import { Cites } from "@/components/cite";
import { LetterBox } from "@/components/letter-box";
import { formatDate } from "@/lib/dates";
import { CHECKED_ON, CLOSE_ORDER, FIRST, LETTERS, LETTER_SOURCES, LIMITS, LIMIT_SOURCES, OTHER_SITES, PARTS, PLATFORMS, SAFETY, SEARCH_YOURSELF, THEFT, pagesOpened, type Step } from "@/lib/yourself/steps";

export const metadata: Metadata = { title: "Check yourself" };

/** What is online about you, and how to get it taken down. Links and letters: it asks for nothing and keeps nothing. */
export default function CheckYourselfPage() {
  const { opened, all } = pagesOpened();
  return (
    <div className="max-w-3xl space-y-10">
      <header>
        <h1 className="text-2xl font-semibold">Check yourself</h1>
        <p className="mt-2">See what others can find about you online, take down what you can, and make companies tell you what they hold.</p>
        <p className="mt-2 text-sm text-muted">
          This page asks you nothing and keeps nothing. Everything on it is a link you open or a letter you send. We opened {opened} of the {all} links in the steps below on {formatDate(CHECKED_ON)} and saw the rest only in search results, so read each page before you rely on it. Some details come from the laws themselves, read in a law database, so you may not find them on the linked page.
        </p>
      </header>

      <section aria-labelledby="safety" className="rounded border-2 border-warn bg-warn-bg p-4">
        <h2 id="safety" className="text-lg font-semibold">
          {SAFETY.title}
        </h2>
        {SAFETY.lines.map((l) => (
          <p key={l} className="mt-1">
            {l}
          </p>
        ))}
        <ul className="mt-2 space-y-1">
          {SAFETY.contacts.map((c) => (
            <li key={c.name}>
              {c.when}:{" "}
              <a className="whitespace-nowrap font-semibold" href={`tel:${c.tel}`}>
                {c.name}
              </a>
              {c.note && ` (${c.note})`}
            </li>
          ))}
        </ul>
        <div className="mt-2">
          <Cites items={SAFETY.sources} />
        </div>
      </section>

      <section aria-labelledby="theft" className="rounded border border-open bg-open-bg p-4">
        <h2 id="theft" className="text-lg font-semibold">
          <a href={THEFT.url}>{THEFT.title}</a>
        </h2>
        <p className="mt-1">{THEFT.does}</p>
        <p className="mt-1">
          {THEFT.act.before}
          <a href={THEFT.act.to}>{THEFT.act.link}</a>
          {THEFT.act.after}
        </p>
        <p className="mt-1">{THEFT.careful}</p>
        <div className="mt-2">
          <Cites items={THEFT.sources} />
        </div>
      </section>

      <section>
        <h2 className="text-xl font-semibold">Do these first</h2>
        <ol className="mt-1 list-decimal space-y-1 pl-5">
          {FIRST.map((f) => (
            <li key={f.text}>
              <a href={f.to}>{f.text}</a>
            </li>
          ))}
        </ol>
      </section>

      <div className="space-y-3">
        {PARTS.map((part) => (
          <Fragment key={part.id}>
            <Fold id={part.id} title={part.title} open={part.id === "find"}>
              {part.intro && <p>{part.intro}</p>}
              {part.id === "find" && (
                <div className="rounded border border-line p-4">
                  <h3 className="font-semibold">Search for yourself</h3>
                  <ol className="mt-1 list-decimal space-y-1 pl-5">
                    {SEARCH_YOURSELF.map((step) => (
                      <li key={step}>{step}</li>
                    ))}
                  </ol>
                  <p className="mt-2">
                    A photo can also give away where and when it was taken. <Link href="/evidence">Check one of yours</Link>: it&rsquo;s never uploaded, but a copy stays in this browser until you remove it, so don&rsquo;t do this on a shared computer.
                  </p>
                </div>
              )}
              <Steps steps={part.steps} />
            </Fold>
            {part.id === "remove" && (
              <Fold id="close" title="Close old accounts">
                <CloseAccounts />
              </Fold>
            )}
          </Fragment>
        ))}
      </div>

      <section id="letters">
        <h2 className="text-xl font-semibold">Letters</h2>
        <p className="mt-1">You fill in the brackets, copy it and send it yourself. They are for your own information, not someone else&rsquo;s. No lawyer has checked them.</p>
        <div className="mt-3 space-y-3">
          {LETTERS.map((l) => (
            <LetterBox key={l.id} id={l.id} title={l.title} before={l.before} start={l.text} unsaved />
          ))}
        </div>
        <div className="mt-2">
          <Cites items={LETTER_SOURCES} />
        </div>
      </section>

      <section>
        <h2 className="text-xl font-semibold">What nobody can promise you</h2>
        <ul className="mt-1 list-disc space-y-1 pl-5">
          {LIMITS.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
        <div className="mt-2">
          <Cites items={LIMIT_SOURCES} />
        </div>
      </section>

      <section className="rounded border border-line bg-card p-4">
        <h2 className="text-lg font-semibold">This page is for you, not for looking someone up</h2>
        <p className="mt-1">
          We leave out tools made for looking other people up, by face, username, email or phone number, because they work the same on someone hiding from an abuser. A few sites here can be used that way too. We link to them because they also let you check or hide your own details. Know about a crime? <Link href="/report">Take it to people who can act on it</Link>.
        </p>
      </section>
    </div>
  );
}

function Steps({ steps }: { steps: Step[] }) {
  return (
    <ul className="mt-2 divide-y divide-line">
      {steps.map((s) => (
        <li key={s.title} className="py-3">
          <a href={s.url} className="font-semibold">
            {s.title}
          </a>
          <span className="block">{s.does}</span>
          {s.careful && <span className="block text-sm text-muted">{s.careful}</span>}
        </li>
      ))}
    </ul>
  );
}

/** The id sits inside the fold, so the browser opens the fold when it jumps there. An in-app Link doesn't: use a plain one. */
function Fold({ id, title, open, children }: { id: string; title: string; open?: boolean; children: React.ReactNode }) {
  return (
    <details open={open} className="rounded border border-line bg-card px-4 py-3">
      <summary className="cursor-pointer">
        <h2 className="inline text-xl font-semibold">{title}</h2>
      </summary>
      <div id={id} className="mt-2">
        {children}
      </div>
    </details>
  );
}

function CloseAccounts() {
  return (
    <>
      <p>{CLOSE_ORDER}</p>
      <ul className="mt-2 divide-y divide-line">
        {PLATFORMS.map((p) => (
          <li key={p.name} className="py-2">
            <span className="flex flex-wrap items-baseline gap-x-4">
              <strong className="w-24">{p.name}</strong>
              <a href={p.copy} aria-label={`${p.name}: get your copy`}>
                Get your copy
              </a>
              <a href={p.close} aria-label={`${p.name}: close the account`}>
                Close the account
              </a>
            </span>
            <span className="block text-sm text-muted">{p.know}</span>
          </li>
        ))}
      </ul>
      <Steps steps={[OTHER_SITES]} />
    </>
  );
}

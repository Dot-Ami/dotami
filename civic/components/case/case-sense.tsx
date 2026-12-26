"use client";

import { useRef, useState } from "react";

import { BUTTON, BasisMark, CardName, FIELD, KindIcon, MAIN, titleOf, useOne, type Desk } from "@/components/case/kit";
import { whenLabel } from "@/lib/case/cards";
import type { Possible } from "@/lib/case/find";
import { JOB_STATES, KINDS, LONGEST, MOST, isFirm, isSubject, newCard, newTie, sameTie, type Card, type Idea, type JobState, type Mark } from "@/lib/case/model";
import { ideaSummary, weighIdeas, type Check } from "@/lib/case/weigh";
import type { Pair, Shared } from "@/lib/money/between";

const FIRST = 5;
const SURE = { 3: "Look at this one first", 2: "Worth checking", 1: "Says little" } as const;

/** What may be missing, what doesn't add up, and which explanation is still standing. */
export function CaseSense({ desk, possible, checks }: { desk: Desk; possible: Possible[]; checks: Check[] }) {
  return (
    <div className="space-y-8">
      <PossibleLinks desk={desk} possible={possible} />
      <PublicRecords desk={desk} />
      <ToCheck desk={desk} checks={checks} />
      <Jobs desk={desk} />
      <Explanations desk={desk} />
    </div>
  );
}

function PossibleLinks({ desk, possible }: { desk: Desk; possible: Possible[] }) {
  const [all, setAll] = useState(false);
  const refused = Object.keys(desk.doc.passed).length;
  const top = useRef<HTMLHeadingElement>(null);
  const answer = (...change: Parameters<Desk["act"]>) => void desk.act(...change).then((kept) => kept && top.current?.focus()); // The suggestion that was answered is gone.
  return (
    <section aria-labelledby="possible">
      <h2 id="possible" ref={top} tabIndex={-1} className="text-lg font-semibold">
        Possible links ({possible.length})
      </h2>
      <p className="max-w-3xl text-sm text-muted">Found by comparing your own cards: names, numbers, days and places. Each one is a question. Say yes only if you can stand behind it.</p>
      {possible.length === 0 ? (
        <p className="mt-2 text-sm">Nothing new. Add more notes, photos or records and look again.</p>
      ) : (
        <ul className="mt-2 space-y-3" data-testid="possible">
          {(all ? possible : possible.slice(0, FIRST)).map((p) => (
            <li key={p.id} className="space-y-1 rounded border border-line bg-card p-3 text-sm [overflow-wrap:anywhere]">
              <p>
                <CardName desk={desk} id={p.from} /> {p.how} <CardName desk={desk} id={p.to} />?
              </p>
              <p>
                {p.because} <span className="text-muted">{SURE[p.strength]}.</span>
              </p>
              <p className="text-muted">{p.but}</p>
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  className={BUTTON}
                  onClick={() =>
                    answer(`Joined: ${titleOf(desk.state.by.get(p.from))} ${p.how} ${titleOf(desk.state.by.get(p.to))}`, (doc) => {
                      if (Object.values(doc.ties).some((t) => sameTie(t, p))) return doc; // Pressed twice, or joined in another tab.
                      const id = crypto.randomUUID();
                      return { ...doc, ties: { ...doc.ties, [id]: newTie(id, p.from, p.to, p.how, p.basis, new Date().toISOString(), { proof: p.proof, note: p.because }) } };
                    })
                  }
                >
                  Yes, join them{p.basis === "guess" ? " as a guess" : ""}
                </button>
                <button type="button" className={BUTTON} onClick={() => answer(`Said no to: ${titleOf(desk.state.by.get(p.from))} ${p.how} ${titleOf(desk.state.by.get(p.to))}`, (doc) => ({ ...doc, passed: { ...doc.passed, [p.id]: true } }))}>
                  No
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-2 flex flex-wrap gap-4 text-sm">
        {possible.length > FIRST && !all && (
          <button type="button" className="underline" onClick={() => setAll(true)}>
            Show all {possible.length}
          </button>
        )}
        {refused > 0 && (
          <button type="button" className="underline" onClick={() => answer("Asked to see the links I said no to", (doc) => ({ ...doc, passed: {} }))}>
            Ask me again about the {refused} I said no to
          </button>
        )}
      </div>
    </section>
  );
}

/** Two organisations side by side in the public records. Only their names leave the case, and only when asked. */
function PublicRecords({ desk }: { desk: Desk }) {
  const listed = desk.state.cards.filter((c) => c.kind === "organisation" && c.records);
  const [picked, setPicked] = useState<string[]>([]);
  const [pairs, setPairs] = useState<Pair[] | null>(null);
  const [words, setWords] = useState("");
  const [most, first] = [6, listed.slice(0, 6).map((c) => c.records!.slug)];
  if (listed.length < 2) {
    const waiting = desk.state.cards.filter((c) => c.kind === "organisation" && !c.records).length;
    return listed.length + waiting < 2 ? null : (
      <section aria-labelledby="records" className="text-sm">
        <h2 id="records" className="text-lg font-semibold">
          In the public records
        </h2>
        <p>Open two organisations and press “Look it up” on each. Then you can see what they share: money, contracts, grants or a federal registration.</p>
      </section>
    );
  }
  const slugs = (picked.length > 0 ? picked : first).slice(0, most);

  async function compare() {
    setWords("Comparing…");
    setPairs(null);
    try {
      const answer = await fetch(`/api/v0/money/between?of=${slugs.map(encodeURIComponent).join(",")}`);
      if (!answer.ok) return setWords(answer.status === 503 ? "The public records aren’t on this computer yet." : "That didn’t work. Try again.");
      setPairs(((await answer.json()) as { data: Pair[] }).data);
      setWords("");
    } catch {
      setWords("The site didn’t answer. Is it still running?");
    }
  }
  const cardOf = (slug: string) => listed.find((c) => c.records!.slug === slug);

  function join(pair: Pair, shared: Shared) {
    const [from, to] = [cardOf(shared.from), cardOf(shared.to)];
    if (!from || !to || from.id === to.id) return;
    void desk.act(`Joined from the public records: ${titleOf(from)} ${shared.how} ${titleOf(to)}`, (doc) => {
      if (Object.values(doc.ties).some((t) => sameTie(t, { from: from.id, to: to.id }) && t.how === shared.how)) return doc;
      const now = new Date().toISOString();
      const [record, tie] = [crypto.randomUUID(), crypto.randomUUID()];
      const read = from.records!.read;
      // The line itself is kept as a record, so the link has something to stand on in the file for police.
      return {
        ...doc,
        cards: { ...doc.cards, [record]: newCard(record, "record", now, { title: `Public records: ${pair.a.name} and ${pair.b.name}`.slice(0, LONGEST.title), text: `${shared.text}\n${shared.but}`, basis: "record", source: `Government records gathered on ${read}, put together by Civic Trace`, link: `/org/${from.records!.slug}` }) },
        ties: { ...doc.ties, [tie]: newTie(tie, from.id, to.id, shared.how, shared.basis, now, { proof: [record] }) },
      };
    });
  }

  return (
    <section aria-labelledby="records" className="space-y-2 text-sm">
      <h2 id="records" className="text-lg font-semibold">
        In the public records
      </h2>
      <fieldset>
        <legend className="text-muted">What do these share? This asks the site about them by name, and sends nothing else from your case.</legend>
        <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
          {listed.map((c) => {
            const slug = c.records!.slug;
            const on = slugs.includes(slug);
            return (
              <label key={c.id} className="flex items-center gap-2">
                <input type="checkbox" checked={on} disabled={!on && slugs.length >= most} onChange={() => setPicked(on ? slugs.filter((s) => s !== slug) : [...slugs, slug])} />
                {titleOf(c)}
              </label>
            );
          })}
        </div>
      </fieldset>
      <button type="button" className={BUTTON} disabled={slugs.length < 2} onClick={() => void compare()}>
        Compare them
      </button>
      <p role="status">{words}</p>
      {pairs && (
        <ul className="space-y-3" data-testid="between">
          {pairs.map((pair) => (
            <li key={`${pair.a.slug}|${pair.b.slug}`} className="rounded border border-line bg-card p-3">
              <h3 className="font-semibold">
                {pair.a.name} and {pair.b.name}
              </h3>
              {pair.shared.length === 0 ? (
                <p>Nothing in these records joins them. The records cover grants, contracts, supplier payments and charity returns, so a private deal wouldn’t show.</p>
              ) : (
                <ul className="mt-1 space-y-2">
                  {pair.shared.map((s) => (
                    <li key={s.text}>
                      {s.text} <span className="text-muted">{s.but}</span>
                      {s.strength > 1 && (
                        <button type="button" className={`${BUTTON} ml-2`} onClick={() => join(pair, s)}>
                          Add this link{s.basis === "guess" ? " as a guess" : ""}
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function ToCheck({ desk, checks }: { desk: Desk; checks: Check[] }) {
  const [all, setAll] = useState(false);
  const listed = new Set(Object.values(desk.doc.jobs).map((j) => j.text));
  return (
    <section aria-labelledby="check">
      <h2 id="check" className="text-lg font-semibold">
        What to check ({checks.length})
      </h2>
      <p className="text-sm text-muted">The first ones matter most. A case is only as good as its weakest link.</p>
      {checks.length === 0 ? (
        <p className="mt-2 text-sm">Nothing stands out. That isn’t the same as being right.</p>
      ) : (
        <ol className="mt-2 space-y-2 text-sm" data-testid="checks">
          {(all ? checks : checks.slice(0, FIRST)).map((c) => (
            <li key={c.id} className="rounded border border-line bg-card p-3 [overflow-wrap:anywhere]">
              <p>{c.text}</p>
              <p className="text-muted">{c.todo}</p>
              <div className="mt-1 flex flex-wrap gap-4">
                {(c.card || c.tie) && (
                  <button type="button" className="underline" aria-label={`Open: ${c.text}`} onClick={() => (c.card ? desk.open(c.card) : desk.join({ tie: c.tie! }))}>
                    Open it
                  </button>
                )}
                {/* One button before and after, so the focus stays on it. */}
                <button type="button" className={listed.has(c.text) ? "text-muted" : "underline"} aria-disabled={listed.has(c.text)} aria-label={`${listed.has(c.text) ? "On your list" : "Put on my list"}: ${c.text}`} onClick={() => void (listed.has(c.text) || addJob(desk, c.text, c.about))}>
                  {listed.has(c.text) ? "On your list" : "Put it on my list"}
                </button>
              </div>
            </li>
          ))}
        </ol>
      )}
      {checks.length > FIRST && !all && (
        <button type="button" className="mt-2 text-sm underline" onClick={() => setAll(true)}>
          Show all {checks.length}
        </button>
      )}
    </section>
  );
}

/** `about` is only for lines the app wrote: the cards named in them, so a line about somebody left out of the file for police is left out too. */
function addJob(desk: Desk, text: string, about?: string[]) {
  const id = crypto.randomUUID();
  return desk.act(`Put on the list: ${text}`, (doc) =>
    about && Object.values(doc.jobs).some((j) => j.text === text) ? doc : { ...doc, jobs: { ...doc.jobs, [id]: { id, text, state: "todo", answer: "", ...(about ? { about } : {}), made: new Date().toISOString() } } },
  );
}

function Jobs({ desk }: { desk: Desk }) {
  const [text, setText] = useState("");
  const one = useOne();
  const jobs = Object.values(desk.doc.jobs).sort((a, b) => Number(a.state === "done") - Number(b.state === "done") || a.made.localeCompare(b.made));
  return (
    <section aria-labelledby="jobs" className="text-sm">
      <h2 id="jobs" className="text-lg font-semibold">
        Your list
      </h2>
      {jobs.length > 0 && (
        <ul className="mt-2 space-y-2" data-testid="jobs">
          {jobs.map((j) => (
            <li key={j.id} className="space-y-2 rounded border border-line bg-card p-3 [overflow-wrap:anywhere]">
              <p className={j.state === "done" ? "text-muted" : ""}>{j.text}</p>
              <div className="flex flex-wrap items-end gap-3">
                <label>
                  Where it stands
                  <select value={j.state} onChange={(e) => {
                      const next = e.target.value as JobState; // Read now: by the time the change is made, the box shows the old one again.
                      void desk.act(`${JOB_STATES[next]}: ${j.text}`, (doc) => (doc.jobs[j.id] ? { ...doc, jobs: { ...doc.jobs, [j.id]: { ...doc.jobs[j.id], state: next } } } : doc));
                    }} className={FIELD}>
                    {(Object.keys(JOB_STATES) as JobState[]).map((s) => (
                      <option key={s} value={s}>
                        {JOB_STATES[s]}
                      </option>
                    ))}
                  </select>
                </label>
                <JobAnswer key={j.answer} start={j.answer} onKeep={(answer) => void desk.act(`Wrote what came of: ${j.text}`, (doc) => (doc.jobs[j.id] ? { ...doc, jobs: { ...doc.jobs, [j.id]: { ...doc.jobs[j.id], answer } } } : doc))} />
                <button type="button" className="pb-2 underline" aria-label={`Remove from my list: ${j.text}`} onClick={() => void desk.act(`Took off the list: ${j.text}`, (doc) => ({ ...doc, jobs: Object.fromEntries(Object.entries(doc.jobs).filter(([k]) => k !== j.id)) }))}>
                  Remove
                </button>
              </div>
              {j.state === "wall" && <WallHelp />}
            </li>
          ))}
        </ul>
      )}
      <form
        className="mt-2 flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) void one(() => addJob(desk, text.trim()).then((kept) => kept && setText("")));
        }}
      >
        <label className="grow font-semibold">
          Something to find out or ask
          <input value={text} onChange={(e) => setText(e.target.value)} maxLength={LONGEST.asking} className={FIELD} />
        </label>
        <button type="submit" className={MAIN}>
          Add to the list
        </button>
      </form>
    </section>
  );
}

/** Kept when the person leaves the box, so each letter isn't a change of its own. */
function JobAnswer({ start, onKeep }: { start: string; onKeep: (answer: string) => void }) {
  const [text, setText] = useState(start);
  return (
    <label className="min-w-48 grow">
      What came of it
      <input value={text} onChange={(e) => setText(e.target.value)} onBlur={() => text.trim() !== start && onKeep(text.trim())} maxLength={1000} className={FIELD} />
    </label>
  );
}

/** What is left when someone won't answer or has covered their tracks: go round, not through. */
function WallHelp() {
  return (
    <ul className="list-disc space-y-1 pl-5" data-testid="wall">
      <li>Ask the other side. A payment, a call or a delivery has two ends, and the other one may have kept its copy.</li>
      <li>
        Ask a public body for its own record of it. The <a href="/say#access-request">access request</a> letter here is a start.
      </li>
      <li>Look at the days around it. A gap that starts or ends on a known day is worth writing down as an event.</li>
      <li>
        Hand it over with the wall in it. Police and regulators can order records that you can’t. <a href="/report">Who to tell</a>
      </li>
    </ul>
  );
}

/** Explanations across the top, what is known down the side. What goes against one says more than what fits it. */
function Explanations({ desk }: { desk: Desk }) {
  const { doc, state } = desk;
  const [text, setText] = useState("");
  const [ordinary, setOrdinary] = useState(false);
  const one = useOne();
  const ideas = Object.values(doc.ideas).sort((a, b) => a.made.localeCompare(b.made));
  const pieces = state.cards.filter((c) => !isSubject(c.kind) && c.basis !== "guess").sort((a, b) => Number(isFirm(b.basis)) - Number(isFirm(a.basis)) || (a.day || "9").localeCompare(b.day || "9"));
  const weighed = weighIdeas(doc, state);
  const change = (words: string, id: string, how: (idea: Idea) => Idea) => void desk.act(words, (d) => (d.ideas[id] ? { ...d, ideas: { ...d.ideas, [id]: how(d.ideas[id]) } } : d));
  return (
    <section aria-labelledby="ideas" className="space-y-3 text-sm">
      <div>
        <h2 id="ideas" className="text-lg font-semibold">
          Explanations
        </h2>
        <p className="max-w-3xl text-muted">It’s easy to see only what fits the answer you already have. So test each explanation by what goes against it.</p>
      </div>
      <p className="rounded border border-line bg-card px-3 py-2" data-testid="idea-summary">
        {ideaSummary(weighed, pieces.length)}
      </p>
      {ideas.length > 0 && pieces.length > 0 && (
        <div className="overflow-x-auto rounded border border-line bg-card" tabIndex={0} role="region" aria-labelledby="ideas">
          <table data-testid="ideas">
            <thead>
              <tr>
                <th scope="col" className="min-w-44 px-3 py-2 text-left">
                  What you have
                </th>
                {ideas.map((i) => (
                  <th key={i.id} scope="col" className="min-w-40 px-3 py-2 text-left align-top [overflow-wrap:anywhere]">
                    {i.text}
                    {i.ordinary && <span className="block font-normal text-muted">An ordinary reason</span>}
                    <button type="button" className="block font-normal underline" aria-label={`Remove the explanation: ${i.text}`} onClick={() => void desk.act(`Removed the explanation: ${i.text}`, (d) => ({ ...d, ideas: Object.fromEntries(Object.entries(d.ideas).filter(([k]) => k !== i.id)) }))}>
                      Remove
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {pieces.map((c) => (
                <Row key={c.id} desk={desk} card={c} ideas={ideas} onMark={(idea, mark) => change(`Marked “${titleOf(c)}” as ${mark === "for" ? "fitting" : mark === "against" ? "going against" : "saying nothing about"} “${idea.text}”`, idea.id, (i) => ({ ...i, marks: mark ? { ...i.marks, [c.id]: mark } : Object.fromEntries(Object.entries(i.marks).filter(([k]) => k !== c.id)) }))} />
              ))}
              <tr className="border-t-2 border-line font-semibold">
                <th scope="row" className="px-3 py-2 text-left">
                  Goes against it
                </th>
                {ideas.map((i) => (
                  <td key={i.id} className="px-3 py-2">
                    {weighed.find((w) => w.idea.id === i.id)!.against.length}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      )}
      {ideas.length < MOST.ideas && (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!text.trim()) return;
            const id = crypto.randomUUID();
            void one(async () => {
              if (!(await desk.act(`Added the explanation: ${text.trim()}`, (d) => ({ ...d, ideas: { ...d.ideas, [id]: { id, text: text.trim(), ordinary, marks: {}, made: new Date().toISOString() } } })))) return;
              setText("");
              setOrdinary(false);
            });
          }}
        >
          <label className="block font-semibold">
            One way to explain it all
            <input value={text} onChange={(e) => setText(e.target.value)} maxLength={LONGEST.idea} className={FIELD} />
          </label>
          <div className="flex flex-wrap items-center gap-4">
            <button type="submit" className={MAIN}>
              Add it
            </button>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={ordinary} onChange={(e) => setOrdinary(e.target.checked)} />
              It’s an ordinary reason, with nobody doing wrong
            </label>
          </div>
        </form>
      )}
    </section>
  );
}

function Row({ desk, card, ideas, onMark }: { desk: Desk; card: Card; ideas: Idea[]; onMark: (idea: Idea, mark: Mark | null) => void }) {
  return (
    <tr className="border-t border-line align-top">
      <th scope="row" className="px-3 py-2 text-left font-normal [overflow-wrap:anywhere]">
        <CardName desk={desk} id={card.id} />
        <span className="flex flex-wrap gap-x-2 text-muted">
          <span className="sr-only">
            <KindIcon kind={card.kind} /> {KINDS[card.kind].name}
          </span>
          {whenLabel(card)} <BasisMark basis={card.basis} />
        </span>
      </th>
      {ideas.map((i) => {
        const mark = i.marks[card.id];
        return (
          <td key={i.id} className="px-3 py-2">
            <select aria-label={`“${titleOf(card)}” and “${i.text}”`} value={mark ?? ""} onChange={(e) => onMark(i, (e.target.value || null) as Mark | null)} className={`rounded border p-1.5 ${mark === "against" ? "border-warn bg-warn-bg font-semibold" : mark === "for" ? "border-line bg-paper" : "border-line bg-card text-muted"}`}>
              <option value="">Says nothing</option>
              <option value="for">Fits it</option>
              <option value="against">Goes against it</option>
            </select>
          </td>
        );
      })}
    </tr>
  );
}

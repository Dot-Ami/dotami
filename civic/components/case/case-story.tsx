"use client";

import { BasisMark, CardName, titleOf, type Desk } from "@/components/case/kit";
import { Thumb } from "@/components/case/thumb";
import { whenLabel } from "@/lib/case/cards";
import { BASES, ROLES, type Basis } from "@/lib/case/model";
import { presence, story, type Frame } from "@/lib/case/story";

/** What happened, one panel at a time, in order. The gaps are written out, because what isn't known is part of the story. */
export function CaseStory({ desk }: { desk: Desk }) {
  const { frames, rows, undated } = story(desk.state);
  return (
    <div className="space-y-6">
      {frames.length === 0 ? (
        <p className="text-sm">
          The story is made from events and photos that have a day.{" "}
          <button type="button" className="underline" onClick={() => desk.open({ kind: "event" })}>
            Add the first thing that happened
          </button>
        </p>
      ) : (
        <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="story">
          {frames.map((f, i) => (
            <Panel key={f.card.id} desk={desk} frame={f} n={i + 1} />
          ))}
        </ol>
      )}

      {rows.length > 0 && (
        <section aria-labelledby="there">
          <h2 id="there" className="text-lg font-semibold">
            Who and what was there
          </h2>
          <p className="text-sm text-muted">The numbers are the panels above. An empty box means you have nothing that puts them there, not that they weren’t. Each mark is as good as the weakest of the link, the panel and the person’s own card.</p>
          <div className="mt-2 overflow-x-auto rounded border border-line bg-card" tabIndex={0} role="region" aria-labelledby="there">
            <table className="text-sm" data-testid="there">
              <thead>
                <tr>
                  <th scope="col" className="sticky left-0 bg-card px-3 py-2 text-left">
                    Card
                  </th>
                  {frames.map((f, i) => (
                    <th key={f.card.id} scope="col" className="min-w-10 px-2 py-2" title={titleOf(f.card)}>
                      {i + 1}
                      <span className="sr-only">: {titleOf(f.card)}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.card.id} className="border-t border-line">
                    <th scope="row" className="sticky left-0 max-w-56 bg-card px-3 py-2 text-left font-normal [overflow-wrap:anywhere]">
                      <CardName desk={desk} id={r.card.id} />
                    </th>
                    {r.at.map((mark, i) => (
                      <td key={frames[i].card.id} className="px-2 py-2 text-center">
                        {mark && (
                          <button type="button" title={`${mark.tie.how}. ${BASES[mark.basis].name}.`} aria-label={`${titleOf(r.card)}, panel ${i + 1}: ${mark.there ? "" : "not placed there, "}${mark.tie.how}. ${BASES[mark.basis].short}.`} onClick={() => desk.join({ tie: mark.tie.id })} className="p-1">
                            <Dot basis={mark.basis} there={mark.there} />
                          </button>
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 flex flex-wrap gap-x-4 text-sm text-muted">
            <span className="inline-flex items-center gap-1">
              <Dot basis="saw" there /> there: seen or on record
            </span>
            <span className="inline-flex items-center gap-1">
              <Dot basis="told" there /> there: told
            </span>
            <span className="inline-flex items-center gap-1">
              <Dot basis="guess" there /> there: a guess
            </span>
            <span className="inline-flex items-center gap-1">
              <Dot basis="saw" there={false} /> comes up, but nothing says they were there
            </span>
          </p>
        </section>
      )}

      {undated.length > 0 && (
        <section aria-labelledby="undated" className="text-sm">
          <h2 id="undated" className="text-lg font-semibold">
            No day yet
          </h2>
          <p className="text-muted">These aren’t in the story. A rough day is enough.</p>
          <ul className="mt-1 space-y-1">
            {undated.map((c) => (
              <li key={c.id}>
                <CardName desk={desk} id={c.id} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function Panel({ desk, frame: { card, gap }, n }: { desk: Desk; frame: Frame; n: number }) {
  const ties = desk.state.ties.filter((t) => t.from === card.id || t.to === card.id);
  const others = ties.map((t) => ({ tie: t, card: desk.state.by.get(t.from === card.id ? t.to : t.from)! }));
  // Its own picture, or one the person has joined to it.
  const picture = desk.items.find((i) => i.id === card.id) ?? desk.items.find((i) => others.some((o) => o.card.id === i.id));
  const who = others.filter((o) => o.card.kind === "person" || o.card.kind === "organisation");
  return (
    <li className="flex flex-col">
      <p className="h-6 text-sm text-muted">{gap && `↓ ${gap}`}</p>
      <article className={`flex grow flex-col rounded border bg-card [overflow-wrap:anywhere] ${card.basis === "guess" ? "border-dashed border-muted" : "border-line"}`} aria-label={`Panel ${n}: ${titleOf(card)}`}>
        {picture && (
          <div className="flex h-44 items-center justify-center overflow-hidden rounded-t border-b border-line bg-paper">
            <Thumb item={picture} alt={picture.said.note || picture.name} className="h-full w-full object-contain" />
          </div>
        )}
        <div className="space-y-1 p-3 text-sm">
          <p className="flex items-center gap-2 text-muted">
            <span className="rounded bg-ink px-2 py-0.5 font-semibold text-paper">{n}</span>
            {whenLabel(card)}
          </p>
          <h3 className="text-base">
            <CardName desk={desk} id={card.id} />
          </h3>
          {picture?.details.saysAi && <p className="font-semibold text-warn">This picture’s file says AI made it, or part of it.</p>}
          {card.where && <p className="text-muted">{card.where}</p>}
          {card.text && card.text !== card.title && <p className="whitespace-pre-line">{card.text.length > 180 ? `${card.text.slice(0, 180)}…` : card.text}</p>}
          {who.length > 0 && (
            <ul>
              {who.map(({ tie, card: c }) => (
                <li key={tie.id} className={presence(tie, card, c) === "guess" ? "border-l-2 border-dashed border-muted pl-2" : ""}>
                  <CardName desk={desk} id={c.id} /> <span className="text-muted">({[tie.from === c.id && tie.how, c.role && ROLES[c.role].toLowerCase().replace("i’m", "I’m")].filter(Boolean).join("; ") || "joined to this"})</span> <BasisMark basis={presence(tie, card, c)} />
                </li>
              ))}
            </ul>
          )}
          <p>
            <span className="text-muted">This panel:</span> <BasisMark basis={card.basis} />
          </p>
        </div>
      </article>
    </li>
  );
}

/** Full when it can be shown, half when it was told, empty when it is a guess. A small grey dash when they only come up. */
function Dot({ basis, there }: { basis: Basis; there: boolean }) {
  if (!there)
    return (
      <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" className="inline-block">
        <path d="M5 8h6" stroke="var(--color-muted)" strokeWidth="2" />
      </svg>
    );
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" className="inline-block">
      <circle cx="8" cy="8" r="6" fill={basis === "saw" || basis === "record" ? "var(--color-doc)" : "none"} stroke="var(--color-doc)" strokeWidth="2" strokeDasharray={basis === "guess" ? "2 2.7" : undefined} />
      {basis === "told" && <path d="M8 2a6 6 0 0 0 0 12Z" fill="var(--color-doc)" />}
    </svg>
  );
}

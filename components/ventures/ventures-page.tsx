"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import { GhostLink, Pill, WordMark } from "@/components/ui";
import { DeleteIdea } from "@/components/ventures/delete-idea";
import type { ReminderState } from "@/components/ventures/figure-reminder-banners";
import { FiguresPanel } from "@/components/ventures/figures-panel";
import { useIdeaReminders } from "@/components/ventures/use-idea-reminders";
import type { VentureLinkKind, VentureSummary } from "@/lib/db/ventures";
import { VENTURE_LINK_KINDS, VENTURE_LINK_LABELS } from "@/lib/db/ventures";
import { INTAKE_GOAL_LABELS, type IntakeGoalId } from "@/lib/journey/types";
import { venturesWords as words } from "@/lib/ventures/words";
import { VENTURE_STAGES, VENTURE_STAGE_LABELS, type VentureStage } from "@/lib/scenarios/types";

/**
 * S2.5.4i — the ideas DB (decided 2026-09-14): every business idea is labelled, saved and
 * stored, and ideas can cross-reference each other so a new project lands next to what is
 * already in progress. One card per idea in the order it was last touched — never in an
 * order the app chose by merit. Stage, notes and cross-references are edited here; everything
 * about the venture itself is edited on the intake and the map.
 */
export function VenturesPage() {
  const router = useRouter();
  const [ventures, setVentures] = useState<VentureSummary[] | null>(null);
  const [dbDown, setDbDown] = useState<string | null>(null);
  const reminders = useIdeaReminders();

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/ventures", { cache: "no-store" });
      const body = (await res.json()) as { ventures: VentureSummary[]; db: { available: boolean; reason?: string } };
      setVentures(body.ventures ?? []);
      setDbDown(body.db?.available === false ? (body.db.reason ?? words.page.noDatabase) : null);
    } catch {
      setVentures([]);
      setDbDown(words.page.noApp);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // Another future starts at the front door, where both ways in are (2026-10-12). The door used resets
  // what it needs: Map it resets the journey, Start here keeps the destination answers already given.
  // A second idea no longer passes through About you (issue #38: app/(journey)/intake/page.tsx).
  function anotherFuture() {
    router.push("/");
  }

  return (
    <div className="flex min-h-[calc(100vh-2.5rem)] flex-col bg-ink">
      {/* data-region marks the blocks the clutter limit counts (docs/ui-spec/README.md, "The layout rule"). */}
      {/* Wraps onto a second line on a phone: on one line its five items ran past a 375 px window. */}
      <nav data-region="nav" className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-rule-soft px-8 py-[18px]">
        <GhostLink href="/" tone="stone">
          {words.page.back}
        </GhostLink>
        <WordMark />
        <p className="ml-auto font-mono text-small uppercase tracking-[0.14em] text-stone">{words.page.name}</p>
        <GhostLink href="/expenses" tone="stone">
          {words.page.expenses}
        </GhostLink>
        <GhostLink href="/settings" tone="stone">
          {words.page.settings}
        </GhostLink>
      </nav>

      <main className="mx-auto w-full max-w-4xl flex-1 px-8 py-10">
        <header data-region="intro" className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-serif text-display font-bold leading-[1.15] tracking-tight text-paper">
              {words.page.heading.lead} <span className="font-normal italic text-maple">{words.page.heading.rest}</span>
            </h1>
            <p className="mt-2 max-w-xl text-lead text-paper-dim">{words.page.intro}</p>
          </div>
          <Pill variant="maple" onClick={anotherFuture}>
            {words.page.another}
          </Pill>
        </header>

        {dbDown ? (
          <p className="mt-6 rounded-lg border border-amber/40 bg-amber/5 px-4 py-3 text-lead text-amber">{dbDown}</p>
        ) : null}

        {ventures === null ? (
          <p className="mt-10 text-lead text-stone">{words.common.loading}</p>
        ) : ventures.length === 0 ? (
          <div data-region="futures" className="mt-10 rounded-lg border border-dashed border-rule p-8 text-center">
            <p className="text-lead text-stone">{words.page.empty}</p>
            <div className="mt-4 flex justify-center">
              <Pill variant="maple" onClick={anotherFuture}>
                {words.page.start}
              </Pill>
            </div>
          </div>
        ) : (
          <ul data-region="futures" className="mt-8 space-y-4">
            {ventures.map((v) => (
              <VentureCard
                key={v.id}
                venture={v}
                all={ventures}
                onChanged={load}
                // null while the setting is being read (or couldn't be): the switch is shown off and can't be used.
                remindMe={reminders.ids === null ? null : reminders.ids.includes(v.id)}
                onRemindMe={(on) => reminders.setReminder(v.id, on)}
                remindFailed={reminders.failed}
                reminders={reminders}
              />
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}

function VentureCard({
  venture,
  all,
  onChanged,
  remindMe,
  onRemindMe,
  remindFailed,
  reminders,
}: {
  venture: VentureSummary;
  all: VentureSummary[];
  onChanged: () => Promise<void>;
  /** The "Remind me about this idea" switch; null = not read yet, so the switch is off and disabled. */
  remindMe: boolean | null;
  onRemindMe: (on: boolean) => void;
  remindFailed: boolean;
  /** The banners' side of the Figure reminders setting (cadences ticked, "Not this time" answers). */
  reminders: ReminderState;
}) {
  const [notes, setNotes] = useState(venture.notes);
  // Goes up when something asks for this idea's "Add a figure" form to open: the "Add figures" button
  // on a banner here, or the same button on the map, which arrives as /ventures#figures-<id>.
  const [addSignal, setAddSignal] = useState(0);
  useEffect(() => {
    if (window.location.hash === `#figures-${venture.id}`) setAddSignal((n) => n + 1);
  }, [venture.id]);
  const [saving, setSaving] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [linkTo, setLinkTo] = useState("");
  const [linkKind, setLinkKind] = useState<VentureLinkKind>("related");
  const [linkNote, setLinkNote] = useState("");

  async function patch(body: { stage?: VentureStage; notes?: string }) {
    setSaving("saving");
    try {
      const res = await fetch(`/api/ventures/${venture.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      setSaving(res.ok ? "saved" : "error");
      if (res.ok) await onChanged();
    } catch {
      setSaving("error");
    }
    window.setTimeout(() => setSaving("idle"), 1800);
  }

  async function addLink() {
    if (!linkTo) return;
    const res = await fetch(`/api/ventures/${venture.id}/links`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ toId: linkTo, kind: linkKind, note: linkNote }),
    });
    if (res.ok) {
      setLinkTo("");
      setLinkNote("");
      await onChanged();
    }
  }

  async function removeLink(linkId: string) {
    const res = await fetch(`/api/ventures/${venture.id}/links?linkId=${encodeURIComponent(linkId)}`, { method: "DELETE" });
    if (res.ok) await onChanged();
  }

  const others = all.filter((o) => o.id !== venture.id && !venture.links.some((l) => l.otherId === o.id));
  const cockpitHref = `/cockpit?venture=${encodeURIComponent(venture.id)}`;

  return (
    <li className="rounded-lg border border-rule bg-ink2 p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 className="truncate font-serif text-xl font-bold tracking-tight text-paper" title={venture.name}>
            {venture.name}
          </h2>
          <VentureFacts venture={venture} />
          {venture.activityTags.length > 0 ? (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {venture.activityTags.map((t) => (
                <span key={t} className="rounded-sm border border-rule px-1.5 py-0.5 font-mono text-label uppercase tracking-wider text-stone">
                  {t}
                </span>
              ))}
            </div>
          ) : null}
          <FirstWords venture={venture} />
        </div>
        {/* Stage and Open in cockpit wrap under each other where the card is narrower than both (a phone). */}
        <div className="flex max-w-full flex-wrap items-center gap-3 sm:shrink-0">
          <label className="flex items-center gap-2 text-body text-stone">
            <span className="font-mono text-label uppercase tracking-[0.14em]">{words.card.stage}</span>
            <select
              value={venture.stage}
              onChange={(e) => void patch({ stage: e.target.value as VentureStage })}
              className="rounded-sm border border-rule bg-ink px-1.5 py-0.5 font-mono text-body text-paper"
            >
              {VENTURE_STAGES.map((s) => (
                <option key={s} value={s}>
                  {VENTURE_STAGE_LABELS[s]}
                </option>
              ))}
            </select>
          </label>
          <Link href={cockpitHref}>
            <Pill variant="maple" size="small">
              {words.card.open}
            </Pill>
          </Link>
        </div>
      </div>

      <div className="mt-4">
        <p className="font-mono text-label uppercase tracking-[0.14em] text-stone">{words.card.notes}</p>
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          onBlur={() => {
            if (notes !== venture.notes) void patch({ notes });
          }}
          rows={3}
          placeholder={words.card.notesPlaceholder}
          className="mt-1.5 w-full resize-y rounded-sm border border-rule bg-ink px-3 py-2 text-lead text-paper outline-hidden placeholder:text-stone-dim focus:border-maple-soft"
        />
        <p className="mt-1 text-right font-mono text-label uppercase tracking-wider text-stone-dim">
          {saving === "saving"
            ? words.card.saving
            : saving === "saved"
              ? words.card.saved
              : saving === "error"
                ? words.card.saveFailed
                : words.card.touched(venture.updatedAt.slice(0, 10))}
        </p>
      </div>

      <div className="mt-4 border-t border-rule-soft pt-3">
        <label className="flex w-fit cursor-pointer items-center gap-2.5 text-lead text-paper has-disabled:cursor-not-allowed has-disabled:opacity-60">
          {/* A native checkbox drawn as a switch, so it keeps its keyboard and screen-reader behaviour. */}
          <input
            type="checkbox"
            role="switch"
            checked={remindMe === true}
            disabled={remindMe === null}
            onChange={(e) => onRemindMe(e.target.checked)}
            className="relative h-5 w-9 shrink-0 cursor-pointer appearance-none rounded-full border border-rule bg-ink transition before:absolute before:left-0.5 before:top-0.5 before:size-3.5 before:rounded-full before:bg-stone before:transition checked:border-maple checked:bg-maple/30 checked:before:translate-x-4 checked:before:bg-maple focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-maple disabled:cursor-not-allowed"
          />
          {words.card.remindMe}
        </label>
        <p className="mt-1 text-body text-stone-dim">
          {words.card.remindHelp.before}{" "}
          <Link href="/settings#figures" className="underline decoration-stone-dim underline-offset-2 hover:text-paper">
            {words.card.remindHelp.link}
          </Link>
          {words.card.remindHelp.after}
        </p>
        {remindFailed ? <p className="mt-1 text-body text-amber">{words.card.remindFailed}</p> : null}
      </div>

      <FiguresPanel ventureId={venture.id} ventureName={venture.name} reminders={reminders} openAddSignal={addSignal} />

      <div className="mt-3 flex flex-wrap items-baseline gap-x-3 gap-y-1 border-t border-rule-soft pt-3">
        <p className="font-mono text-label uppercase tracking-[0.14em] text-stone">{words.card.expenses.heading}</p>
        <p className="text-body text-stone-dim">{words.card.expenses.line}</p>
        {/* Only the idea's id goes in the address; the records themselves load in the page's request bodies. */}
        <Link
          href={`/expenses?idea=${encodeURIComponent(venture.id)}`}
          className="ml-auto text-body text-paper underline decoration-stone-dim underline-offset-2 hover:text-maple"
        >
          {words.card.expenses.link}
        </Link>
      </div>

      <div className="mt-3 border-t border-rule-soft pt-3">
        <p className="font-mono text-label uppercase tracking-[0.14em] text-stone">{words.card.links.heading}</p>
        {venture.links.length === 0 ? (
          <p className="mt-1 text-body text-stone-dim">{words.card.links.none}</p>
        ) : (
          <ul className="mt-1.5 space-y-1">
            {venture.links.map((l) => (
              <li key={l.id} className="flex flex-wrap items-baseline gap-2 text-body">
                <span className="font-mono text-label uppercase tracking-wider text-maple">
                  {VENTURE_LINK_LABELS[l.kind]}
                </span>
                <Link href={`/cockpit?venture=${encodeURIComponent(l.otherId)}`} className="font-semibold text-paper hover:underline">
                  {l.otherName}
                </Link>
                {l.note ? <span className="text-stone">— {l.note}</span> : null}
                <button type="button" onClick={() => void removeLink(l.id)} className="ml-auto text-small text-stone-dim hover:text-maple">
                  {words.card.links.remove}
                </button>
              </li>
            ))}
          </ul>
        )}
        {others.length > 0 ? (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <select
              value={linkKind}
              onChange={(e) => setLinkKind(e.target.value as VentureLinkKind)}
              className="rounded-sm border border-rule bg-ink px-1.5 py-0.5 font-mono text-small text-paper"
            >
              {VENTURE_LINK_KINDS.map((k) => (
                <option key={k} value={k}>
                  {VENTURE_LINK_LABELS[k]}
                </option>
              ))}
            </select>
            <select
              value={linkTo}
              onChange={(e) => setLinkTo(e.target.value)}
              className="rounded-sm border border-rule bg-ink px-1.5 py-0.5 font-mono text-small text-paper"
            >
              <option value="">{words.card.links.chooseIdea}</option>
              {others.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
            <input
              value={linkNote}
              onChange={(e) => setLinkNote(e.target.value)}
              placeholder={words.card.links.why}
              className="min-w-[160px] flex-1 rounded-sm border border-rule bg-ink px-2 py-0.5 text-body text-paper outline-hidden placeholder:text-stone-dim focus:border-maple-soft"
            />
            <Pill variant="ghost" size="small" onClick={() => void addLink()} disabled={!linkTo}>
              {words.card.links.add}
            </Pill>
          </div>
        ) : null}
      </div>

      {/* Delete this idea, at the foot of its card (his pick of 2026-12-06, picks page d1 = A). It stays on the card
          through its two questions and its "deleted" line; Close there reloads the list, and the card is gone. */}
      <div className="mt-3 border-t border-rule-soft pt-3">
        <DeleteIdea ventureId={venture.id} onDeleted={() => void onChanged()} />
      </div>
    </li>
  );
}

/** The card's line under the idea's name: kind · province · structure · first-year estimate (exported for tests). */
export function VentureFacts({
  venture,
}: {
  venture: Pick<VentureSummary, "type" | "typeSaid" | "province" | "structure" | "structureSource" | "targetRevenueY1">;
}) {
  return (
    <p className="mt-0.5 text-body capitalize text-stone">
      {/* A type nobody was asked for is the intake's starting value, not theirs (2026-10-23). DotAmi's words in
          its place are drawn as written: the line's capitalize had set them "Type Not Said" (2026-10-24). */}
      {venture.typeSaid ? venture.type : <span className="normal-case">{words.card.typeNotSaid}</span>} · {venture.province} {words.card.structure}{" "}
      {venture.structureSource === "assumed" ? words.card.structureNotSet : venture.structure}
      {venture.targetRevenueY1 > 0 ? words.card.firstYear(venture.targetRevenueY1.toLocaleString("en-CA")) : ""}
    </p>
  );
}

/**
 * What the person said when they started this idea (2026-10-11): the sentence they typed on the front
 * door, word for word in quotation marks with the day they typed it, and the goal chips as they stood on
 * the intake when the map opened, under the chips' own names. Some chips can be marked from the sentence
 * and confirmed on the intake's "Did we get this right?", so the line doesn't say "you picked".
 * Shown, never edited or summarised. Nothing can change the sentence yet; "Your statements" on What
 * DotAmi knows removes it. Nothing on the map reads either.
 */
function FirstWords({ venture }: { venture: VentureSummary }) {
  const goals = venture.goals.filter((g): g is IntakeGoalId => g in INTAKE_GOAL_LABELS).map((g) => INTAKE_GOAL_LABELS[g]);
  if (!venture.firstWords && goals.length === 0) return null;
  return (
    <div className="mt-3 max-w-[60ch]">
      {venture.firstWords ? (
        <>
          <p className="font-mono text-label uppercase tracking-[0.14em] text-stone">
            {words.card.firstWords.inYourWords} {venture.firstWords.saidAt}
          </p>
          {/* whitespace-pre-wrap: the sentence is shown exactly as typed, spaces and line breaks too. */}
          <p className="mt-1 whitespace-pre-wrap font-serif text-lead italic leading-snug text-paper-dim">
            “{venture.firstWords.text}”
          </p>
        </>
      ) : null}
      {goals.length > 0 ? (
        <p className="mt-1.5 text-body text-stone">
          {words.card.firstWords.goals} {goals.join(" · ")}
        </p>
      ) : null}
    </div>
  );
}

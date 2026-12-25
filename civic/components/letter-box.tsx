"use client";

import { useEffect, useMemo, useState } from "react";

import { load, save } from "@/lib/local-store";
import { unfilledPlaceholders } from "@/lib/rules/approval";
import { checkText } from "@/lib/rules/moderation";

/**
 * A letter to start from. The person edits it, copies it and sends it themselves: there is no send
 * button, because nothing here may contact anyone. Wording that states wrongdoing as fact gets a
 * warning, not a block: it is the writer's letter. The starting text isn't checked, because a
 * record's own words ("fraud investigation services") aren't the writer's.
 *
 * With `unsaved`, nothing is written to the browser: a letter about yourself holds your name and
 * account, and someone else may use the same computer.
 */
export function LetterBox({ id, title, start, sendTo, before, unsaved = false }: { id: string; title: string; start: string; sendTo?: { label: string; url: string }; before?: string; unsaved?: boolean }) {
  const key = `letter:${id}`;
  const [text, setText] = useState(start);
  const [copied, setCopied] = useState<"no" | "yes" | "failed">("no");
  useEffect(() => setText(unsaved ? start : load(key, start)), [key, start, unsaved]);
  const claim = useMemo(() => {
    const given = new Set(checkText(start).map((f) => f.match.toLowerCase()));
    return checkText(text).find((f) => f.kind === "accusation" && !given.has(f.match.toLowerCase()));
  }, [text, start]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied("yes");
    } catch {
      setCopied("failed");
    }
  }

  return (
    <details className="rounded border border-act bg-act-bg p-3">
      <summary className="cursor-pointer font-semibold">{title}</summary>
      {before && <p className="mt-2 text-sm">{before}</p>}
      <label className="mt-2 block text-sm">
        {unsaved ? "Make it yours, and copy it before you leave: it isn't saved anywhere." : "Make it yours. It stays in this browser until you copy it."}
        <textarea
          className="mt-1 block h-72 w-full rounded border border-line bg-card p-2 font-mono text-sm"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            if (!unsaved) save(key, e.target.value);
            setCopied("no");
          }}
        />
      </label>
      {claim && (
        <p role="alert" className="mt-2 text-sm text-warn">
          &ldquo;{claim.match}&rdquo; states wrongdoing as fact. You&rsquo;re more likely to get an answer, and less likely to be sued, if you ask it as a question and say which record made you ask.
        </p>
      )}
      {unfilledPlaceholders(text).length > 0 && <p className="mt-2 text-sm text-open">Fill in the parts in [brackets] before you send it.</p>}
      <div className="mt-2 flex flex-wrap items-center gap-3 text-sm">
        <button type="button" onClick={copy} className="rounded border border-act bg-card px-3 py-1.5 font-semibold">
          Copy the letter
        </button>
        {text !== start && (
          <button
            type="button"
            className="underline"
            onClick={() => {
              setText(start);
              if (!unsaved) save(key, start);
              setCopied("no");
            }}
          >
            Start again
          </button>
        )}
        {sendTo && <a href={sendTo.url}>{sendTo.label}</a>}
        <span role="status">{copied === "yes" ? "Copied. You send it." : copied === "failed" ? "Your browser wouldn't copy it. Select the text and copy it yourself." : ""}</span>
      </div>
    </details>
  );
}

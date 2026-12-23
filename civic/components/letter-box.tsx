"use client";

import { useEffect, useMemo, useState } from "react";

import { load, save } from "@/lib/local-store";
import { unfilledPlaceholders } from "@/lib/rules/approval";
import { checkText } from "@/lib/rules/moderation";

/**
 * A letter to start from. The person edits it, copies it and sends it themselves: there is no send
 * button, because nothing here may contact anyone. Wording that states wrongdoing as fact has to
 * change before it can be copied. The rest of the check is a reminder, since a letter to an office
 * rightly carries the writer's own contact details.
 */
export function LetterBox({ id, title, start, sendTo }: { id: string; title: string; start: string; sendTo?: { label: string; url: string } }) {
  const key = `letter:${id}`;
  const [text, setText] = useState(start);
  const [copied, setCopied] = useState<"no" | "yes" | "failed">("no");
  useEffect(() => setText(load(key, start)), [key, start]);
  const findings = useMemo(() => checkText(text), [text]);
  const blocked = findings.filter((f) => f.kind === "accusation");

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
      <label className="mt-2 block text-sm">
        Make it yours. It stays in this browser until you copy it.
        <textarea
          className="mt-1 block h-72 w-full rounded border border-line bg-card p-2 font-mono text-sm"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            save(key, e.target.value);
            setCopied("no");
          }}
        />
      </label>
      {blocked.length > 0 && (
        <p role="alert" className="mt-2 text-sm text-warn">
          &ldquo;{blocked[0].match}&rdquo; states wrongdoing as fact. Ask it as a question, and say which record made you ask. Then you can copy it.
        </p>
      )}
      {unfilledPlaceholders(text).length > 0 && <p className="mt-2 text-sm text-open">Fill in the parts in [brackets] before you send it.</p>}
      <div className="mt-2 flex flex-wrap items-center gap-3 text-sm">
        <button type="button" onClick={copy} disabled={blocked.length > 0} className="rounded border border-act bg-card px-3 py-1.5 font-semibold disabled:opacity-50">
          Copy the letter
        </button>
        {text !== start && (
          <button
            type="button"
            className="underline"
            onClick={() => {
              setText(start);
              save(key, start);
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

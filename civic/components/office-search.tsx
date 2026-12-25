"use client";

import { useRef, useState } from "react";

import { OfficeLine } from "@/components/office-list";
import type { RoleAnswer } from "@/lib/roles/queries";
import { HOLDING_OFFICE, SAME_NAME } from "@/lib/roles/rules";

/**
 * Looks a name up in this computer's list of public offices. It asks with a request of its own
 * instead of a page address, so the name isn't left in the browser's history.
 */
export function OfficeSearch() {
  const [name, setName] = useState("");
  const [answer, setAnswer] = useState<RoleAnswer | { failed: true } | null>(null);
  const asked = useRef(0);

  async function look() {
    const turn = ++asked.current;
    let next: typeof answer = { failed: true };
    try {
      const response = await fetch(`/api/v0/offices?name=${encodeURIComponent(name)}`, { cache: "no-store" });
      if (response.ok) next = ((await response.json()) as { data: RoleAnswer }).data;
    } catch {
      // The app isn't answering; the message below says so.
    }
    if (turn === asked.current) setAnswer(next); // a slow first answer never replaces a newer one
  }

  return (
    <section aria-labelledby="by-name" className="rounded border border-act bg-act-bg p-4">
      <h2 id="by-name" className="text-xl font-semibold">
        Look up a name
      </h2>
      <form
        className="mt-2 flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void look();
        }}
      >
        <label className="block grow text-sm">
          First and last name
          <input
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              asked.current++;
              setAnswer(null); // the answer below is always about the name in the box
            }}
            maxLength={100}
            autoComplete="off"
            className="mt-1 block w-full rounded border border-line bg-card p-2 text-base"
          />
        </label>
        <button type="submit" className="rounded bg-act px-4 py-2 font-semibold text-card">
          Look up
        </button>
      </form>
      <p className="mt-1 text-sm">What you type is compared with the list on this computer. It isn&rsquo;t saved, and it isn&rsquo;t sent to any other site.</p>

      <div aria-live="polite" data-testid="office-answer">
        {answer && "failed" in answer && <p className="mt-3">That didn&rsquo;t work. Check the app is still running, then try again.</p>}
        {answer && "found" in answer && (
          <>
            {answer.message && <p className="mt-3 font-semibold">{answer.message}</p>}
            {answer.message && answer.found.length === 0 && name.trim().includes(" ") && <p className="text-sm">That says nothing else about the person. The list leaves a lot out, as shown below. If you expected someone, try the longer or shorter form of the first name.</p>}
            {answer.found.length > 0 && (
              <p className="mt-3 text-sm">
                {HOLDING_OFFICE} {answer.found.length > 1 && SAME_NAME}
              </p>
            )}
            <ul className="mt-2 space-y-3">
              {answer.found.map((person) => (
                <li key={person.code} className="rounded border border-line bg-card p-4">
                  <h3 className="text-lg font-semibold">{person.name}</h3>
                  {person.note && <p className="text-sm font-semibold">{person.note}</p>}
                  <ul className="mt-2 space-y-2">
                    {person.offices.map((o, i) => (
                      <li key={i}>
                        <OfficeLine office={o} />
                      </li>
                    ))}
                  </ul>
                  <p className="mt-2 text-xs text-muted">Record code: {person.code}</p>
                </li>
              ))}
            </ul>
            {answer.more && <p className="mt-2 text-sm">There are more. Type the full first name to narrow it down.</p>}
          </>
        )}
      </div>
    </section>
  );
}

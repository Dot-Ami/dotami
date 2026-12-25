"use client";

import { useEffect, useState } from "react";

import { load, save } from "@/lib/local-store";
import type { Mla } from "@/lib/money/queries";

/** Pick a riding, see who represents it. The choice stays in this browser. */
export function MlaFinder({ list }: { list: Mla[] }) {
  const [riding, setRiding] = useState("");
  useEffect(() => setRiding(load("riding", "")), []);
  const mine = list.find((m) => m.riding === riding);
  return (
    <section id="mla" aria-labelledby="mla-title" className="rounded border border-act bg-act-bg p-4">
      <h2 id="mla-title" className="text-xl font-semibold">
        Who is your MLA?
      </h2>
      {list.length === 0 ? (
        <p className="mt-1">
          The list isn&rsquo;t on this computer yet. Use the Assembly&rsquo;s own: <a href="https://www.assembly.ab.ca/members/members-of-the-legislative-assembly">Members of the Legislative Assembly</a>.
        </p>
      ) : (
        <>
          <label className="mt-2 block text-sm">
            Your riding
            <select
              value={riding}
              onChange={(e) => {
                setRiding(e.target.value);
                save("riding", e.target.value);
              }}
              className="mt-1 block max-w-full rounded border border-line bg-card p-2"
            >
              <option value="">Pick one</option>
              {list.map((m) => (
                <option key={m.riding}>{m.riding}</option>
              ))}
            </select>
          </label>
          <p className="mt-1 text-sm">
            Not sure? <a href="https://www.elections.ab.ca/resources/maps/">Look at the riding maps</a>. If yours isn&rsquo;t in the list, the seat was empty when this was downloaded: write to the minister, or to a neighbouring MLA.
          </p>
          {mine && !mine.name && (
            <p className="mt-3" data-testid="mla">
              This MLA isn&rsquo;t shown here. The Assembly&rsquo;s own list says how to reach them: <a href="https://www.assembly.ab.ca/members/members-of-the-legislative-assembly">Members of the Legislative Assembly</a>.
            </p>
          )}
          {mine?.name && (
            <p className="mt-3" data-testid="mla">
              <strong>
                {mine.title ? `${mine.title} ` : ""}
                {mine.name}
              </strong>
              {mine.party && ` (${mine.party})`}
              <br />
              {mine.email && <span className="select-all [overflow-wrap:anywhere]">{mine.email}</span>}
              {mine.email && mine.phone && " · "}
              {mine.phone && <a href={`tel:${mine.phone}`}>{mine.phone}</a>}
            </p>
          )}
        </>
      )}
    </section>
  );
}

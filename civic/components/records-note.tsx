import Link from "next/link";

import { formatDate } from "@/lib/dates";
import { downloadedOn } from "@/lib/money/queries";

/** Above everything built from real records: what this is, how fresh, and what a pattern isn't. */
export function RecordsNote({ children }: { children?: React.ReactNode }) {
  const day = downloadedOn();
  return (
    <p role="note" data-testid="records-note" className="mb-6 rounded border border-doc bg-doc-bg px-4 py-2 text-sm">
      <strong className="text-doc">Real government records</strong>
      {day && <>, as downloaded on {formatDate(day)}</>}. {children ?? "Totals cover only what each file covers. We try to leave private people out, but some names get through, and a firm can carry its owner’s name."}{" "}
      <Link href="/data">Sources and limits</Link>
    </p>
  );
}

/** Shown wherever real records belong when nobody has built the data on this computer yet. */
export function NotBuilt() {
  return (
    <div className="rounded border border-open bg-open-bg p-4" data-testid="not-built">
      <h1 className="text-xl font-semibold">The public records aren&rsquo;t on this computer yet</h1>
      <p className="mt-1">
        This tool reads government files that you download yourself, so you can check it worked from the same ones. If you built them before, this version needs them built again. In the <code>civic</code> folder, run:
      </p>
      <pre className="mt-2 overflow-x-auto rounded bg-card p-3 text-sm">npm run data</pre>
      <p className="mt-2 text-sm text-muted">
        About 1.8 GB to download and 45 minutes, most of it waiting between requests: the list of who held office alone is about 250 pages on the Assembly&rsquo;s site, and there are 37 charity files. You can stop it and start it again. It takes about 700 MB on disk.
      </p>
    </div>
  );
}

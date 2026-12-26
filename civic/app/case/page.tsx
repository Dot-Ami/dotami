import type { Metadata } from "next";
import Link from "next/link";

import { CaseList } from "@/components/case/case-list";

export const metadata: Metadata = { title: "Your cases" };

export default function CasesPage() {
  return (
    <div className="space-y-6">
      <header className="max-w-3xl space-y-2">
        <h1 className="text-2xl font-semibold">Work on a case</h1>
        <p className="text-muted">Keep everything about one matter together: what you saw, what you were told, photos, papers and dates. See how it joins up, find what’s missing, and hand it to police.</p>
        <p>
          It all stays in this browser, on this computer. One thing is ever sent, and only when you press “Look it up” or “Compare them”: the name of an organisation, to this site’s own records. Anyone who uses this browser can open it, so lock the computer when you leave it.
        </p>
        <p role="note" className="rounded border border-warn bg-warn-bg px-3 py-2 text-sm">
          If someone is in danger, call 911 now. This can wait. <Link href="/report">Who to tell about anything else</Link>
        </p>
      </header>
      <CaseList />
    </div>
  );
}

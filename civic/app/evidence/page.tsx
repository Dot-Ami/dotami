import type { Metadata } from "next";

import { EvidenceDesk } from "@/components/evidence-desk";

export const metadata: Metadata = { title: "Photos and videos" };

export default function EvidencePage() {
  return (
    <div className="space-y-6">
      <header className="max-w-3xl">
        <h1 className="text-2xl font-semibold">Photos and videos</h1>
        <p className="mt-2 text-muted">Keep what you were given, check when and where it was taken, and cover people&rsquo;s faces before you share it. To tie a file to one question, open that question and add it there.</p>
      </header>
      <EvidenceDesk />
    </div>
  );
}

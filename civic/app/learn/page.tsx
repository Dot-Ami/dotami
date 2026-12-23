import type { Metadata } from "next";
import Link from "next/link";

import { Cites } from "@/components/cite";
import { STAGES } from "@/lib/say/learn";

export const metadata: Metadata = { title: "How a public dollar travels" };

export default function LearnPage() {
  return (
    <div className="max-w-3xl space-y-6">
      <header>
        <h1 className="text-2xl font-semibold">How a public dollar travels</h1>
        <p className="mt-2">Seven stops in Alberta&rsquo;s yearly money cycle, April to March, and where you can get a word in.</p>
      </header>
      <ol className="space-y-4">
        {STAGES.map((s, i) => (
          <li key={s.title} className="rounded border border-line bg-card p-4">
            <h2 className="text-lg font-semibold">
              {i + 1}. {s.title}
            </h2>
            <p className="mt-1">{s.what}</p>
            <p className="mt-1 text-sm text-muted">Who: {s.who}</p>
            {s.you && (
              <p className="mt-1">
                <strong className="text-act">Your way in:</strong> <Link href={s.you.href}>{s.you.text}</Link>
              </p>
            )}
            <div className="mt-2">
              <Cites items={s.citations} />
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

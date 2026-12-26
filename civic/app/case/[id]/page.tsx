import type { Metadata } from "next";

import { CaseDesk } from "@/components/case/case-desk";

// The server only ever sees a random id: the case itself is in the browser.
export const metadata: Metadata = { title: "Case" };

export default async function CasePage({ params }: { params: Promise<{ id: string }> }) {
  return <CaseDesk id={(await params).id} />;
}

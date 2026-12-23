import { DEMO_CLOCK, DEMO_NOTICE } from "@/lib/demo/world";
import { formatDate } from "@/lib/dates";

/** On every page of the worked example, above everything, and it can't be dismissed. */
export function DemoBanner() {
  return (
    <div role="note" aria-label="Demo data notice" data-testid="demo-banner" className="mb-6 rounded border-2 border-demo bg-demo-bg px-4 py-2 text-sm">
      <p>
        <strong className="text-demo">DEMO: invented data.</strong> This worked example shows the method on a made-up case. {DEMO_NOTICE} It runs on a
        fictional timeline; its &ldquo;today&rdquo; is {formatDate(DEMO_CLOCK)}. The real records are under Follow the money.
      </p>
    </div>
  );
}

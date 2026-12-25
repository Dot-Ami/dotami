import Link from "next/link";

const TABS = [
  { id: "grants", href: "/money", label: "Grants it gave" },
  { id: "paid", href: "/money/paid", label: "Suppliers it paid" },
  { id: "charities", href: "/charities", label: "Charities" },
] as const;

/**
 * The two halves of what Alberta's departments hand out, which don't overlap (the supplier list leaves
 * grants out), and what charities say they got from governments, which overlaps with both.
 */
export function MoneyTabs({ here }: { here: (typeof TABS)[number]["id"] }) {
  return (
    <nav aria-label="Kinds of spending" className="flex flex-wrap gap-2">
      {TABS.map((t) => (
        <Link key={t.id} href={t.href} aria-current={t.id === here ? "page" : undefined} className={`rounded border px-3 py-1.5 no-underline ${t.id === here ? "border-ink bg-ink text-paper" : "border-line bg-card"}`}>
          {t.label}
        </Link>
      ))}
    </nav>
  );
}

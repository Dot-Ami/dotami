"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/money", label: "Follow the money", also: ["/org", "/charities", "/charity"] },
  { href: "/questions", label: "Questions" },
  { href: "/offices", label: "Who held office" },
  { href: "/case", label: "Your cases" },
  { href: "/evidence", label: "Photos and videos" },
  { href: "/say", label: "Have your say" },
  { href: "/report", label: "Report wrongdoing" },
  { href: "/check-yourself", label: "Check yourself" },
  { href: "/method", label: "How it works", also: ["/data", "/issues", "/sources"] },
];

export function SiteNav() {
  const path = usePathname();
  return (
    <nav aria-label="Site" className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
      {LINKS.map((link) => {
        const here = [link.href, ...(link.also ?? [])].some((p) => path === p || path.startsWith(`${p}/`));
        return (
          <Link key={link.href} href={link.href} aria-current={here ? "page" : undefined} className={here ? "font-semibold text-ink" : ""}>
            {link.label}
          </Link>
        );
      })}
    </nav>
  );
}

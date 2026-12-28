"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

/** Marks the current page. `exact` also requires that no deeper page is open. */
export function NavLink(props: { href: string; exact?: boolean; className?: string; children: ReactNode }) {
  const { href, exact = false, className, children } = props;
  const path = usePathname();
  const current = path === href ? "page" : !exact && path.startsWith(`${href}/`) ? "true" : undefined;
  return (
    <Link href={href} aria-current={current} className={className}>
      {children}
    </Link>
  );
}

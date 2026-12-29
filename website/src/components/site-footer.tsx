import Link from "next/link";
import { footerNav, site } from "@/config/site";
import { Logo } from "./logo";

export function SiteFooter() {
  return (
    <footer className="border-t">
      <div className="shell grid gap-12 py-14 md:grid-cols-[1.4fr_2fr]">
        <div className="max-w-xs">
          <Logo />
          <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
            Open source under {site.license}. Lagball is not affiliated with Google. Chrome and Lighthouse are names of
            their products.
          </p>
        </div>
        <nav aria-label="Footer" className="grid grid-cols-2 gap-10 sm:grid-cols-3">
          {footerNav.map((group) => (
            <div key={group.title}>
              <h2 className="text-sm font-semibold">{group.title}</h2>
              <ul className="mt-3 space-y-1">
                {group.links.map((link) => (
                  <li key={link.href}>
                    <Link
                      href={link.href}
                      className="inline-block py-1 text-sm text-muted-foreground transition-colors hover:text-foreground"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      </div>
    </footer>
  );
}

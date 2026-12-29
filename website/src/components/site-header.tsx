import Link from "next/link";
import { Button } from "@/components/ui/button";
import { mainNav, site } from "@/config/site";
import { GitHubMark, Logo } from "./logo";
import { MobileNav } from "./mobile-nav";
import { NavLink } from "./nav-link";
import { SearchButton } from "./search";
import { ThemeToggle } from "./theme";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 bg-background">
      <div className="shell flex h-16 items-center gap-2">
        <Link href="/" className="mr-6 rounded-sm" aria-label="Lagball, home">
          <Logo />
        </Link>
        <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
          {mainNav.map((item) => (
            <NavLink
              key={item.href}
              href={item.href}
              className="rounded-md px-3 py-2 text-sm text-muted-foreground transition-colors hover:text-foreground aria-[current]:text-foreground"
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-1">
          <SearchButton shortcut className="mr-2 hidden sm:inline-flex lg:w-52" />
          <Button variant="ghost" size="icon" asChild className="hidden sm:inline-flex">
            <a href={site.links.github} aria-label="Lagball on GitHub">
              <GitHubMark />
            </a>
          </Button>
          <ThemeToggle />
          <Button asChild className="ml-1 hidden sm:inline-flex">
            <Link href="/downloads">Download</Link>
          </Button>
          <MobileNav />
        </div>
      </div>
      <div aria-hidden="true" className="spectrum-line opacity-55" />
    </header>
  );
}

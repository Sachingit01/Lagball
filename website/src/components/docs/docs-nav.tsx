import { NavLink } from "@/components/nav-link";
import { docHref, docsNav } from "@/config/docs";

export function DocsNav({ label }: { label: string }) {
  return (
    <nav aria-label={label}>
      {docsNav.map((section) => (
        <div key={section.title} className="mt-6 first:mt-0 max-lg:first:mt-4">
          <h2 className="px-2 text-sm font-semibold">{section.title}</h2>
          <ul className="mt-1.5">
            {section.pages.map((page) => (
              <li key={page.slug}>
                <NavLink
                  href={docHref(page.slug)}
                  exact
                  className="block rounded-sm px-2 py-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground aria-[current]:bg-accent aria-[current]:text-foreground"
                >
                  {page.title}
                </NavLink>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}

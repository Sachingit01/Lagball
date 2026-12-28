"use client";

import { MenuIcon } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { mainNav, site } from "@/config/site";
import { SearchButton } from "./search";

const LINKS = [...mainNav, { href: "/downloads", label: "Download" }] as const;

export function MobileNav() {
  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Open the menu" className="md:hidden">
          <MenuIcon />
        </Button>
      </SheetTrigger>
      <SheetContent className="p-6">
        <SheetTitle>Menu</SheetTitle>
        <SheetDescription className="sr-only">Pages of this website</SheetDescription>
        <SearchButton className="w-full" />
        <nav aria-label="Main" className="flex flex-col">
          {LINKS.map((item) => (
            <SheetClose key={item.href} asChild>
              <Link href={item.href} className="border-b py-3.5 text-lg">
                {item.label}
              </Link>
            </SheetClose>
          ))}
          <a href={site.links.github} className="py-3.5 text-lg">
            GitHub
          </a>
        </nav>
      </SheetContent>
    </Sheet>
  );
}

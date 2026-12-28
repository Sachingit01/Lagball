import Link from "next/link";
import { SearchButton } from "@/components/search";
import { Button } from "@/components/ui/button";

export const metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <div className="shell py-24 md:py-36">
      <p className="font-mono text-sm text-destructive">GET, status 404</p>
      <h1 className="display mt-4 max-w-3xl text-5xl md:text-7xl">There is nothing at this address.</h1>
      <div aria-hidden="true" className="mt-10 max-w-3xl">
        <div className="ruler" />
        <div className="h-3 w-24 bg-scripting" />
      </div>
      <p className="mt-8 max-w-xl text-lg text-muted-foreground">
        The page does not exist or has moved. Search the documentation, or start again from the home page.
      </p>
      <div className="mt-8 flex flex-wrap gap-3">
        <Button asChild>
          <Link href="/">Go to the home page</Link>
        </Button>
        <SearchButton />
      </div>
    </div>
  );
}

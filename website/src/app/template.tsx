import { type ReactNode, ViewTransition } from "react";

/** Fades between the main sections of the website. Browsers without view transitions switch at once. */
export default function Template({ children }: { children: ReactNode }) {
  return <ViewTransition>{children}</ViewTransition>;
}

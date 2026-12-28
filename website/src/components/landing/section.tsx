import type { ReactNode } from "react";

interface Props {
  readonly id: string;
  readonly title: string;
  readonly intro?: ReactNode;
  readonly children: ReactNode;
  readonly className?: string;
}

/** A landmark with a heading. The layout inside is up to each section. */
export function Section({ id, title, intro, children, className = "" }: Props) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className={`py-20 md:py-28 ${className}`}>
      <div className="shell">
        <h2 id={`${id}-title`} className="display max-w-4xl text-4xl md:text-[3.4rem]">
          {title}
        </h2>
        {intro && <p className="mt-5 max-w-2xl text-lg leading-relaxed text-muted-foreground">{intro}</p>}
        {children}
      </div>
    </section>
  );
}

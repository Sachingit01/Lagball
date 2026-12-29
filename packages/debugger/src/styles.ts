// Pure CSS logic: which declaration wins, and how an edited rule is written back.
import type { StyleDeclaration, StyleRule } from "@lagball/contracts";

type Declaration = StyleRule["declarations"][number];
interface Property {
  readonly name: string;
  readonly value: string;
  readonly important?: boolean;
  readonly disabled?: boolean;
  readonly parsedOk?: boolean;
  readonly range?: unknown;
  readonly longhandProperties?: readonly { name: string }[];
}
export interface RawRule extends Omit<StyleRule, "declarations"> {
  readonly properties: readonly Property[];
}

/** Properties that pass from an element to its children. Custom properties do too. */
const INHERITED =
  /^(--.*|color|font.*|line-height|letter-spacing|word-.*|text-(align|indent|transform|shadow|wrap|rendering|size-adjust|underline-position).*|white-space.*|visibility|cursor|direction|list-style.*|quotes|orphans|widows|tab-size|hyphens|border-(collapse|spacing)|caption-side|empty-cells|overflow-wrap|writing-mode|accent-color|caret-color|color-scheme|pointer-events|user-select|fill.*|stroke.*)$/;

/** Rules come strongest first. A declaration is overridden when a stronger one sets all that it sets. */
export function markOverridden(rules: readonly RawRule[]): StyleRule[] {
  const winners = new Map<string, Declaration>();
  const claim = (important: boolean) =>
    rules.map(({ properties, inheritedFrom }) =>
      // Within a rule the last declaration wins.
      properties.toReversed().map((p): [Property, Declaration] | null => {
        // Entries without a place in the text are longhands that the browser derived.
        if (!p.range || (p.important ?? false) !== important) return null;
        if (inheritedFrom !== null && !INHERITED.test(p.name)) return null;
        const own: Declaration = {
          name: p.name,
          value: p.value.replace(/\s*!important\s*$/, ""),
          important,
          enabled: !p.disabled,
          valid: p.parsedOk ?? true,
          overridden: false,
        };
        if (!own.enabled || !own.valid) return [p, own];
        const parts = p.longhandProperties?.length ? p.longhandProperties.map((l) => l.name) : [p.name];
        const free = parts.filter((name) => !winners.has(name));
        for (const name of free) winners.set(name, own);
        return [p, { ...own, overridden: free.length === 0 }];
      }),
    );
  const strong = claim(true);
  const normal = claim(false);
  return rules.map(({ properties, ...rule }, r) => ({
    ...rule,
    declarations: properties.flatMap((_, i) => {
      const at = properties.length - 1 - i;
      const found = strong[r]?.[at] ?? normal[r]?.[at];
      return found ? [found[1]] : [];
    }),
  }));
}

/** A disabled declaration is kept as a comment, which is how browsers show it again. */
export const ruleText = (declarations: readonly StyleDeclaration[]): string =>
  declarations
    .map(({ name, value, important, enabled }) => {
      const text = `${name}: ${value}${important ? " !important" : ""};`;
      return enabled ? text : `/* ${text} */`;
    })
    .join(" ");

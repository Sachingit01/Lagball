# UI guidelines

- Colors, spacing and type come from the tokens in `apps/desktop/src/renderer/styles.css`. Color never carries meaning alone.
- Views of the debug browser share one frame (`DebugPanel.tsx`): opening, navigation, conditions and closing exist only there.
- Every visible control does something or is disabled.
- Missing values read "n/a", "unavailable" or "no data", never 0.
- Name the source and method beside estimates (sampled, simulated, rAF cadence).
- Large lists are virtualized; dense charts use Canvas with a table or text equivalent.
- Keyboard: Ctrl+K commands, Ctrl+E record or stop, arrows in the request table and timeline, +/- zoom.
- Tables show a bounded number of rows with "Show more". Long lists of requests and events are virtualized.
- Nothing interactive inside a tab. Drafts that a user would miss live in a store, since hidden panels are unmounted.
- Destructive actions ask first and say what is deleted. `tests/labs.e2e.ts` runs axe on every panel in both themes.

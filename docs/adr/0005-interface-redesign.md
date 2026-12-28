# ADR 0005: Interface redesign

Status: proposed, waiting for the owner to try it. Date: 2026-12-29.

| Topic | Built | Reason | Cost to change |
| --- | --- | --- | --- |
| Docking | Dockview stays, its tab strip is hidden by default | The tabs repeated the sidebar. The plan asks for dockable panels, so a button brings them back | Low |
| Dropdowns | The native `select` styled with `appearance: base-select` | Themed lists with the native keyboard behaviour, no component library | Low |
| Icons | Drawn in `icons.tsx` | No dependency for about 25 paths | Low |
| Fonts | System fonts | Nothing to bundle or load | Low |
| Saved layout | Dock, tab and sidebar choices in the existing `layout` setting | Layouts saved by 0.1.x still load | Low |

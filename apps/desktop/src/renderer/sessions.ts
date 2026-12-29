import type { Session } from "@lagball/contracts";

export const sessionName = (s: Session) =>
  `${new Date(s.createdAt).toLocaleString()}${s.label ? `, ${s.label}` : `, ${s.kind}`}${s.release ? ` [${s.release}]` : ""}${s.state === "completed" ? "" : ` (${s.state})`}`;

/** Sessions with equal conditions can be compared without reservations. */
export const conditionKey = (s: Session) =>
  s.conditions && JSON.stringify(Object.entries(s.conditions).sort(([a], [b]) => a.localeCompare(b)));

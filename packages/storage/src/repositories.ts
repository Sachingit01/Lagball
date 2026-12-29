import { randomUUIDv7 } from "node:crypto";
import {
  type Annotation,
  type Budget,
  type BudgetFields,
  type Environment,
  LagballError,
  type Metric,
  type NetworkRequest,
  type Project,
  type RunGroup,
  type Scenario,
  type ScenarioFields,
  type Session,
  type SessionMetric,
  type SessionState,
  type Settings,
} from "@lagball/contracts";
import { desc, eq, getTableColumns, sql } from "drizzle-orm";
import type { Db } from "./database.ts";
import {
  annotations,
  budgets,
  environments,
  networkRequests,
  projects,
  runGroups,
  scenarios,
  sessionMetrics,
  sessions,
  settings,
} from "./schema.ts";

/** Insertion order. Ids made within the same millisecond are not ordered. */
const inserted = sql`rowid`;
const now = () => new Date().toISOString();

function found<T>(row: T | undefined, what: string): T {
  if (row === undefined) throw new LagballError("not_found", `${what} not found`);
  return row;
}

/** Maps a UNIQUE violation to a readable conflict; everything else propagates. */
function unique<T>(message: string, write: () => T): T {
  try {
    return write();
  } catch (error) {
    const cause = (error as { cause?: unknown }).cause ?? error;
    if ((cause as { code?: string }).code === "SQLITE_CONSTRAINT_UNIQUE") throw new LagballError("conflict", message);
    throw error;
  }
}

export function projectRepository(db: Db) {
  return {
    list: (): Project[] => db.select().from(projects).orderBy(desc(projects.updatedAt), desc(inserted)).all(),
    get: (id: string): Project => found(db.select().from(projects).where(eq(projects.id, id)).get(), "Project"),
    create(fields: { name: string; description: string }): Project {
      const at = now();
      const row = { id: randomUUIDv7(), ...fields, createdAt: at, updatedAt: at };
      db.insert(projects).values(row).run();
      return row;
    },
    update({ id, ...fields }: { id: string; name: string; description: string }): Project {
      return found(
        db
          .update(projects)
          .set({ ...fields, updatedAt: now() })
          .where(eq(projects.id, id))
          .returning()
          .get(),
        "Project",
      );
    },
    delete(id: string): void {
      found(db.delete(projects).where(eq(projects.id, id)).returning().get(), "Project");
    },
  };
}

export function environmentRepository(db: Db) {
  const conflict = "This project already has an environment with that name";
  return {
    list: (projectId: string): Environment[] =>
      db.select().from(environments).where(eq(environments.projectId, projectId)).orderBy(environments.name).all(),
    get: (id: string): Environment =>
      found(db.select().from(environments).where(eq(environments.id, id)).get(), "Environment"),
    create(fields: { projectId: string; name: string; baseUrl: string }): Environment {
      found(db.select().from(projects).where(eq(projects.id, fields.projectId)).get(), "Project");
      const at = now();
      const row = { id: randomUUIDv7(), ...fields, createdAt: at, updatedAt: at };
      unique(conflict, () => db.insert(environments).values(row).run());
      return row;
    },
    update({ id, ...fields }: { id: string; name: string; baseUrl: string }): Environment {
      return found(
        unique(conflict, () =>
          db
            .update(environments)
            .set({ ...fields, updatedAt: now() })
            .where(eq(environments.id, id))
            .returning()
            .get(),
        ),
        "Environment",
      );
    },
    delete(id: string): void {
      found(db.delete(environments).where(eq(environments.id, id)).returning().get(), "Environment");
    },
  };
}

const TERMINAL: readonly SessionState[] = ["completed", "failed", "cancelled"];

export function sessionRepository(db: Db) {
  const get = (id: string): Session => found(db.select().from(sessions).where(eq(sessions.id, id)).get(), "Session");
  return {
    get,
    list: (projectId: string): Session[] =>
      db.select().from(sessions).where(eq(sessions.projectId, projectId)).orderBy(desc(inserted)).all(),
    create(
      fields: Pick<Session, "projectId" | "environmentId" | "label" | "kind"> &
        Partial<Pick<Session, "groupId" | "variant" | "release" | "createdAt">>,
    ): Session {
      const at = now();
      const row: Session = {
        id: randomUUIDv7(),
        release: "",
        groupId: null,
        variant: null,
        createdAt: at,
        ...fields,
        pinned: false,
        conditions: null,
        state: "created",
        updatedAt: at,
      };
      db.insert(sessions).values(row).run();
      return row;
    },
    update(id: string, change: Partial<Pick<Session, "label" | "release" | "pinned" | "conditions">>): Session {
      return found(
        db
          .update(sessions)
          .set({ ...change, updatedAt: now() })
          .where(eq(sessions.id, id))
          .returning()
          .get(),
        "Session",
      );
    },
    setState(id: string, state: SessionState): Session {
      return found(
        db.update(sessions).set({ state, updatedAt: now() }).where(eq(sessions.id, id)).returning().get(),
        "Session",
      );
    },
    delete(id: string): void {
      if (!TERMINAL.includes(get(id).state)) throw new LagballError("conflict", "Stop the session before deleting it");
      db.delete(sessions).where(eq(sessions.id, id)).run();
    },
    /** A session still active at startup lost its process; mark it failed. */
    failInterrupted(): number {
      let count = 0;
      for (const row of db.select().from(sessions).all()) {
        if (TERMINAL.includes(row.state)) continue;
        this.setState(row.id, "failed");
        count++;
      }
      return count;
    },
  };
}

export function networkRepository(db: Db) {
  return {
    /** Swaps in the full list, so periodic saves of a running recording can be repeated. */
    replace(sessionId: string, requests: readonly NetworkRequest[]): void {
      db.transaction((tx) => {
        tx.delete(networkRequests).where(eq(networkRequests.sessionId, sessionId)).run();
        for (const request of requests) {
          const { id, startMs, url, type, status } = request;
          tx.insert(networkRequests)
            .values({ sessionId, id, startMs, url, type, status, data: JSON.stringify(request) })
            .run();
        }
      });
    },
    list: (sessionId: string): NetworkRequest[] =>
      db
        .select({ data: networkRequests.data })
        .from(networkRequests)
        .where(eq(networkRequests.sessionId, sessionId))
        .orderBy(networkRequests.startMs)
        .all()
        .map((row) => JSON.parse(row.data) as NetworkRequest),
  };
}

export function metricRepository(db: Db) {
  return {
    replace(sessionId: string, metrics: readonly Metric[]): void {
      db.transaction((tx) => {
        tx.delete(sessionMetrics).where(eq(sessionMetrics.sessionId, sessionId)).run();
        for (const metric of metrics)
          tx.insert(sessionMetrics)
            .values({ sessionId, ...metric })
            .run();
      });
    },
    bySession: (sessionId: string): SessionMetric[] =>
      db.select().from(sessionMetrics).where(eq(sessionMetrics.sessionId, sessionId)).all(),
    byProject: (projectId: string): SessionMetric[] =>
      db
        .select(getTableColumns(sessionMetrics))
        .from(sessionMetrics)
        .innerJoin(sessions, eq(sessions.id, sessionMetrics.sessionId))
        .where(eq(sessions.projectId, projectId))
        .orderBy(sessionMetrics.sessionId)
        .all(),
  };
}

export function runGroupRepository(db: Db) {
  return {
    list: (projectId: string): RunGroup[] =>
      db.select().from(runGroups).where(eq(runGroups.projectId, projectId)).orderBy(desc(inserted)).all(),
    get: (id: string): RunGroup => found(db.select().from(runGroups).where(eq(runGroups.id, id)).get(), "Run group"),
    create(fields: Omit<RunGroup, "id" | "createdAt">): RunGroup {
      const row = { id: randomUUIDv7(), ...fields, createdAt: now() };
      db.insert(runGroups).values(row).run();
      return row;
    },
  };
}

export function budgetRepository(db: Db) {
  const flat = ({ data, ...ids }: { id: string; projectId: string; data: BudgetFields }): Budget => ({
    ...data,
    ...ids,
  });
  return {
    list: (projectId: string): Budget[] =>
      db.select().from(budgets).where(eq(budgets.projectId, projectId)).orderBy(inserted).all().map(flat),
    create(projectId: string, data: BudgetFields): Budget {
      const row = { id: randomUUIDv7(), projectId, data };
      db.insert(budgets).values(row).run();
      return flat(row);
    },
    update: (id: string, data: BudgetFields): Budget =>
      flat(found(db.update(budgets).set({ data }).where(eq(budgets.id, id)).returning().get(), "Budget")),
    delete(id: string): void {
      found(db.delete(budgets).where(eq(budgets.id, id)).returning().get(), "Budget");
    },
  };
}

export function scenarioRepository(db: Db) {
  const get = (id: string): Scenario =>
    found(db.select().from(scenarios).where(eq(scenarios.id, id)).get(), "Scenario");
  return {
    get,
    list: (projectId: string): Scenario[] =>
      db.select().from(scenarios).where(eq(scenarios.projectId, projectId)).orderBy(desc(inserted)).all(),
    create(projectId: string, definition: ScenarioFields): Scenario {
      const row = { id: randomUUIDv7(), projectId, revision: 1, definition, updatedAt: now() };
      db.insert(scenarios).values(row).run();
      return row;
    },
    update(id: string, definition: ScenarioFields): Scenario {
      const revision = get(id).revision + 1;
      return found(
        db
          .update(scenarios)
          .set({ definition, revision, updatedAt: now() })
          .where(eq(scenarios.id, id))
          .returning()
          .get(),
        "Scenario",
      );
    },
    delete(id: string): void {
      found(db.delete(scenarios).where(eq(scenarios.id, id)).returning().get(), "Scenario");
    },
  };
}

export function annotationRepository(db: Db) {
  return {
    list: (sessionId: string): Annotation[] =>
      db.select().from(annotations).where(eq(annotations.sessionId, sessionId)).orderBy(annotations.startMs).all(),
    create(fields: Omit<Annotation, "id">): Annotation {
      const row = { id: randomUUIDv7(), ...fields };
      db.insert(annotations).values(row).run();
      return row;
    },
    delete(id: string): void {
      found(db.delete(annotations).where(eq(annotations.id, id)).returning().get(), "Annotation");
    },
  };
}

export function settingsRepository(db: Db) {
  const defaults: Settings = { theme: "dark", layout: null, firstParty: [], storageWarnGb: 5 };
  const get = (): Settings => {
    const stored = Object.fromEntries(
      db
        .select()
        .from(settings)
        .all()
        .map((row) => [row.key, JSON.parse(row.value) as unknown]),
    );
    return { ...defaults, ...stored };
  };
  return {
    get,
    update(patch: Partial<Settings>): Settings {
      db.transaction((tx) => {
        for (const [key, value] of Object.entries(patch)) {
          const json = JSON.stringify(value);
          tx.insert(settings)
            .values({ key, value: json })
            .onConflictDoUpdate({ target: settings.key, set: { value: json } })
            .run();
        }
      });
      return get();
    },
  };
}
